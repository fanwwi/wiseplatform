"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  History,
  Info,
  Link2,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import TaskBankPicker from "../assignments/TaskBankPicker";
import { MILESTONE_STATUS_TO_UI, PRIORITY_OPTIONS } from "../../lib/apiMappers";
import { formatDateTime } from "../../lib/formatters";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import {
  documentsApi,
  validateAssignmentSubmissionFile,
} from "../../lib/services/documentsApi";
import { goalsApi } from "../../lib/services/goalsApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import styles from "./GoalsWorkspace.module.css";

function normalizeLinkDraft(rawUrl, rawTitle, invalidMessage) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return { link: null, error: "" };
  const safe = toSafeExternalUrl(trimmed);
  if (!safe) return { link: null, error: invalidMessage };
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

/**
 * Full 6-section Milestone Detail modal:
 * 1. Milestone Overview
 * 2. Assignments & Interactive Checklist (plus Option A / Option B attachment for Admin & Primary Curator)
 * 3. Resources & Links
 * 4. Student Submission / Curator Review area (with confirmation)
 * 5. Curator Feedback
 * 6. Review History
 */
export default function MilestoneDetailModal({
  open,
  mode = "student",
  readOnly = false,
  onMutated,
  onClose,
  tr,
  locale = "en",
}) {
  const goalProp = open?.goal || null;
  const milestoneProp = open?.milestone || null;
  const goalId = goalProp?.id;
  const milestoneId = milestoneProp?.id;

  const isReadOnly = readOnly || mode === "secondary-curator";
  const canManage =
    !isReadOnly &&
    (mode === "admin" ||
      mode === "primary-curator" ||
      mode === "curator" ||
      mode === "mentor");
  const isStudent = !isReadOnly && mode === "student";

  const [detailGoal, setDetailGoal] = useState(goalProp);
  const [milestone, setMilestone] = useState(milestoneProp);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);

  // Checklist optimistic toggling
  const [togglingItemId, setTogglingItemId] = useState(null);

  // Student submission draft state
  const [submissionNote, setSubmissionNote] = useState(
    () => milestoneProp?.submissionNote || "",
  );
  const [draftLinks, setDraftLinks] = useState(() =>
    Array.isArray(milestoneProp?.links) ? milestoneProp.links : [],
  );
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [attachedDocIds, setAttachedDocIds] = useState(() =>
    Array.isArray(milestoneProp?.attachments)
      ? milestoneProp.attachments.map((a) => a.documentId).filter(Boolean)
      : [],
  );
  const [studentDocs, setStudentDocs] = useState([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  // Curator review state
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [confirmDecision, setConfirmDecision] = useState(null); // "APPROVED" | "NEEDS_REVISION" | "UNDER_REVIEW" | null

  // Option A / Option B / Task Bank assignment management state (Admin & Primary Curator)
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [assignTab, setAssignTab] = useState("bank"); // "bank" | "existing" | "new"
  const [existingAssignments, setExistingAssignments] = useState([]);
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [newTaskForm, setNewTaskForm] = useState({
    templateId: "",
    sourceTemplateTitle: "",
    title: "",
    description: "",
    instructions: "",
    submissionRequirements: "",
    categoryId: "",
    deadlineAt: "",
    priority: "MEDIUM",
    checklistText: "",
  });

  const loadDetail = useCallback(async () => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!goalId || !milestoneId) return undefined;
    let active = true;
    goalsApi
      .getMilestoneDetail(goalId, milestoneId)
      .then((res) => {
        if (!active) return;
        const nextGoal = res.goal || null;
        const nextMs = res.milestone || null;
        if (nextGoal) setDetailGoal(nextGoal);
        if (nextMs) {
          setMilestone(nextMs);
          setSubmissionNote(nextMs.submissionNote || "");
          setDraftLinks(Array.isArray(nextMs.links) ? nextMs.links : []);
          setAttachedDocIds(
            Array.isArray(nextMs.attachments)
              ? nextMs.attachments.map((a) => a.documentId).filter(Boolean)
              : [],
          );
        }
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Could not load milestone details.", "Не удалось загрузить детали этапа."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [goalId, milestoneId, reloadTick, tr]);

  const resolvedStudentId = detailGoal?.studentId || goalProp?.studentId;

  useEffect(() => {
    if (!resolvedStudentId) return;
    let active = true;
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
  }, [resolvedStudentId]);

  useEffect(() => {
    if (!canManage || !showAssignPanel || !resolvedStudentId) return;
    let active = true;
    assignmentsApi
      .list({ studentId: resolvedStudentId, limit: 100 })
      .then((assignRes) => {
        if (!active) return;
        setExistingAssignments(
          (assignRes?.data || []).filter((a) => a.milestoneId !== milestoneId),
        );
      })
      .catch(() => {
        if (active) {
          setExistingAssignments([]);
        }
      });
    return () => {
      active = false;
    };
  }, [canManage, showAssignPanel, resolvedStudentId, milestoneId]);

  if (!open || !goalId || !milestoneId) return null;

  const activeGoal = detailGoal || goalProp;
  const activeMs = milestone || milestoneProp;
  const rawStatus = activeMs?.rawStatus || "NOT_STARTED";
  const isApproved = rawStatus === "APPROVED";
  const isLocked = Boolean(activeMs?.isLocked);
  const canStudentSubmit =
    isStudent &&
    !isApproved &&
    !isLocked &&
    !["SUBMITTED", "UNDER_REVIEW"].includes(rawStatus);
  const canEditResources =
    !isApproved && !isLocked && (canManage || canStudentSubmit || rawStatus === "NEEDS_REVISION");

  const assignmentHrefBase =
    mode === "admin"
      ? "/admin/assignments"
      : mode === "mentor"
        ? "/mentor/assignments"
        : mode === "curator" || mode === "primary-curator" || mode === "secondary-curator"
          ? "/curator/assignments"
          : "/student/assignments";

  const invalidLinkMsg = tr(
    "Please enter a valid http(s) URL (e.g., https://docs.google.com/...).",
    "Введите корректную ссылку http(s) (например, https://docs.google.com/...).",
  );

  function handleAddLink() {
    const { link, error: linkErr } = normalizeLinkDraft(
      linkUrl,
      linkTitle,
      invalidLinkMsg,
    );
    if (linkErr) {
      setError(linkErr);
      return;
    }
    if (!link) return;
    setError("");
    setDraftLinks((prev) =>
      prev.some((l) => l.url === link.url) ? prev : [...prev, link],
    );
    setLinkTitle("");
    setLinkUrl("");
  }

  async function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !resolvedStudentId) return;

    for (const file of files) {
      const check = validateAssignmentSubmissionFile(file);
      if (!check.valid) {
        setError(
          check.code === "FILE_TOO_LARGE"
            ? tr(
                `File "${file.name}" exceeds the 5 MB limit.`,
                `Файл «${file.name}» превышает лимит 5 МБ.`,
              )
            : tr(
                `Unsupported file type for "${file.name}". Allowed: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.`,
                `Неподдерживаемый тип файла «${file.name}». Разрешены: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.`,
              ),
        );
        e.target.value = "";
        return;
      }
    }

    setUploadingFile(true);
    setError("");
    try {
      const uploadedIds = [];
      for (const file of files) {
        const doc = await documentsApi.uploadFile({
          file,
          studentId: resolvedStudentId,
          title: file.name,
          documentType: "OTHER",
          folder: "submissions",
        });
        if (doc?.id) {
          uploadedIds.push(doc.id);
          setStudentDocs((prev) =>
            prev.some((d) => d.id === doc.id) ? prev : [doc, ...prev],
          );
        }
      }
      setAttachedDocIds((prev) => [...new Set([...prev, ...uploadedIds])]);
      setNotice(
        tr(
          "File uploaded (<= 5 MB) and attached.",
          "Файл загружен (<= 5 МБ) и прикреплён.",
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("File upload failed.", "Не удалось загрузить файл."),
      );
    } finally {
      setUploadingFile(false);
      e.target.value = "";
    }
  }

  async function handleToggleChecklistItem(assignmentId, item) {
    if (isReadOnly || isApproved || isLocked) return;
    setTogglingItemId(item.id);
    setError("");
    try {
      await assignmentsApi.toggleChecklistItem(
        assignmentId,
        item.id,
        !item.isCompleted,
      );
      await loadDetail();
      await onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to update checklist item.", "Ошибка обновления пункта чек-листа."),
      );
    } finally {
      setTogglingItemId(null);
    }
  }

  async function handleSubmitMilestone() {
    if (!canStudentSubmit) return;
    setBusy(true);
    setError("");
    try {
      let finalLinks = draftLinks;
      if (linkUrl.trim()) {
        const { link, error: lErr } = normalizeLinkDraft(
          linkUrl,
          linkTitle,
          invalidLinkMsg,
        );
        if (lErr) {
          setError(lErr);
          setBusy(false);
          return;
        }
        if (link && !finalLinks.some((l) => l.url === link.url)) {
          finalLinks = [...finalLinks, link];
        }
      }

      await goalsApi.submitMilestone(goalId, milestoneId, {
        submissionNote,
        links: finalLinks,
        documentIds: attachedDocIds,
      });
      setConfirmSubmit(false);
      setLinkTitle("");
      setLinkUrl("");
      setNotice(
        tr(
          "Milestone submitted for review.",
          "Этап отправлен на проверку.",
        ),
      );
      await loadDetail();
      await onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to submit milestone.", "Не удалось отправить этап."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCuratorDecision(decision) {
    if (!canManage || isApproved) return;
    if (decision === "NEEDS_REVISION" && !reviewFeedback.trim()) {
      setError(
        tr(
          "Please provide feedback before requesting a revision.",
          "Укажите комментарий перед отправкой этапа на доработку.",
        ),
      );
      return;
    }

    setBusy(true);
    setError("");
    try {
      await goalsApi.reviewMilestone(goalId, milestoneId, {
        decision,
        feedback: reviewFeedback,
      });
      setConfirmDecision(null);
      setReviewFeedback("");
      setNotice(
        decision === "APPROVED"
          ? tr(
              "Milestone approved. Goal progress has been recalculated automatically.",
              "Этап утверждён. Прогресс цели автоматически пересчитан.",
            )
          : decision === "UNDER_REVIEW"
            ? tr("Milestone marked as Under Review.", "Этап переведён в статус проверки.")
            : tr(
                "Revision requested and student notified.",
                "Запрошена доработка, студент уведомлён.",
              ),
      );
      await loadDetail();
      await onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Review action failed.", "Ошибка проверки этапа."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAttachExistingOrTemplate() {
    if (!selectedExistingId) {
      setError(
        tr(
          "Select an existing assignment first.",
          "Сначала выберите существующее задание.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      await goalsApi.attachMilestoneAssignments(goalId, milestoneId, {
        existingAssignmentIds: [selectedExistingId],
      });
      setSelectedExistingId("");
      setShowAssignPanel(false);
      setNotice(
        tr(
          "Assignment attached to milestone and synchronized with global Assignments.",
          "Задание прикреплено к этапу и синхронизировано с общим списком заданий.",
        ),
      );
      await loadDetail();
      await onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to attach assignment.", "Не удалось прикрепить задание."),
      );
    } finally {
      setBusy(false);
    }
  }

  function handleSelectTemplateFromBank(tpl) {
    setNewTaskForm({
      templateId: tpl.id,
      sourceTemplateTitle: tpl.title || "",
      title: tpl.title || "",
      description: tpl.description || "",
      instructions: tpl.instructions || "",
      submissionRequirements: tpl.submissionFormat || "",
      categoryId: tpl.categoryId || "",
      deadlineAt: activeMs?.dueDate || "",
      priority: tpl.rawPriority || "MEDIUM",
      checklistText: Array.isArray(tpl.checklist)
        ? tpl.checklist.filter(Boolean).join("\n")
        : "",
    });
    setAssignTab("new");
  }

  async function handleCreateNewMilestoneAssignment(e) {
    e.preventDefault();
    if (!newTaskForm.title.trim()) return;
    setBusy(true);
    setError("");
    try {
      const checklist = newTaskForm.checklistText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      await goalsApi.attachMilestoneAssignments(goalId, milestoneId, {
        newAssignments: [
          {
            ...(newTaskForm.templateId ? { templateId: newTaskForm.templateId } : {}),
            ...(newTaskForm.categoryId ? { categoryId: newTaskForm.categoryId } : {}),
            title: newTaskForm.title.trim(),
            description: newTaskForm.description.trim() || undefined,
            instructions: newTaskForm.instructions.trim() || undefined,
            submissionRequirements:
              newTaskForm.submissionRequirements.trim() || undefined,
            deadlineAt: newTaskForm.deadlineAt || activeMs?.dueDate || undefined,
            priority: newTaskForm.priority || "MEDIUM",
            ...(checklist.length > 0 ? { checklist } : {}),
          },
        ],
      });
      setNewTaskForm({
        templateId: "",
        sourceTemplateTitle: "",
        title: "",
        description: "",
        instructions: "",
        submissionRequirements: "",
        categoryId: "",
        deadlineAt: "",
        priority: "MEDIUM",
        checklistText: "",
      });
      setShowAssignPanel(false);
      setNotice(
        tr(
          "Assignment created in unified Assignments DB and linked to this milestone.",
          "Задание создано в единой базе заданий и связано с этим этапом.",
        ),
      );
      await loadDetail();
      await onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to create assignment.", "Не удалось создать задание."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDetachAssignment(assignmentId) {
    if (!canManage || isApproved) return;
    setBusy(true);
    setError("");
    try {
      await goalsApi.detachMilestoneAssignment(goalId, milestoneId, assignmentId);
      setNotice(
        tr(
          "Assignment detached from this milestone.",
          "Задание откреплено от этого этапа.",
        ),
      );
      await loadDetail();
      await onMutated?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not detach assignment.", "Не удалось открепить задание."),
      );
    } finally {
      setBusy(false);
    }
  }

  const resolvedAttachments = attachedDocIds.map((docId) => {
    const fromMs = (activeMs?.attachments || []).find((a) => a.documentId === docId);
    const fromStudentDocs = studentDocs.find((d) => d.id === docId);
    const isExternalLink = Boolean(
      fromMs?.isExternalLink || fromStudentDocs?.isExternalLink,
    );
    const externalUrl =
      fromMs?.externalUrl || fromStudentDocs?.externalUrl || null;
    return {
      documentId: docId,
      isExternalLink,
      externalUrl,
      title:
        fromMs?.title ||
        fromStudentDocs?.title ||
        fromStudentDocs?.originalFileName ||
        docId,
    };
  });

  const assignments = Array.isArray(activeMs?.assignments) ? activeMs.assignments : [];
  const reviews = Array.isArray(activeMs?.reviews) ? activeMs.reviews : [];

  return (
    <Modal
      title={activeMs?.title || tr("Milestone Details", "Детали этапа")}
      subtitle={
        activeGoal
          ? `${tr("Goal", "Цель")}: ${activeGoal.title} (${activeGoal.progress}% ${tr("approved", "утверждено")})`
          : undefined
      }
      onClose={onClose}
      maxWidth={820}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {error && (
          <div className={styles.modalError} role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div
            role="status"
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              background: "var(--wise-success-bg, #ecfdf5)",
              border: "1px solid var(--wise-success-border, #a7f3d0)",
              color: "var(--wise-success-text, #065f46)",
              fontSize: 13,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* 1. MILESTONE OVERVIEW */}
        <section
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface-alt)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--wise-muted)" }}>
              1. {tr("Milestone Overview", "Обзор этапа")}
            </strong>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <StatusBadge value={MILESTONE_STATUS_TO_UI[rawStatus] || rawStatus} />
              {activeMs?.dueDate && (
                <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
                  <Clock size={11} /> {tr("Deadline", "Дедлайн")}: {activeMs.dueDate}
                </span>
              )}
              {activeMs?.curatorName && (
                <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                  {tr("Curator", "Куратор")}: {activeMs.curatorName}
                </span>
              )}
            </div>
          </div>

          {isLocked && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 9,
                background: "var(--wise-warning-bg, #fffbeb)",
                border: "1px solid var(--wise-warning-border, #fde68a)",
                color: "var(--wise-warning-text, #92400e)",
                fontSize: 12.5,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Lock size={14} />
              <span>
                {tr(
                  "Sequential progression is enabled on this goal. Complete and get approval on earlier milestones first.",
                  "В этой цели включено последовательное прохождение. Сначала получите утверждение по предыдущим этапам.",
                )}
              </span>
            </div>
          )}

          {activeMs?.description ? (
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--wise-text)" }}>
              {activeMs.description}
            </p>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No detailed description provided.", "Описание этапа не добавлено.")}
            </p>
          )}
        </section>

        {/* INSTANT CURATOR SUBMISSION SUMMARY (immediately visible what the student submitted) */}
        {(activeMs?.submittedAt ||
          activeMs?.submissionNote ||
          ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "NEEDS_REVISION"].includes(rawStatus)) && (
          <section className={styles.curatorSubmissionBanner}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <strong style={{ fontSize: 13, color: "var(--wise-navy)" }}>
                {tr("What the Student Submitted", "Что именно отправил студент")}
              </strong>
              {activeMs?.submittedAt && (
                <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                  {tr("Submitted", "Отправлено")}: {formatDateTime(activeMs.submittedAt, locale)}
                </span>
              )}
            </div>

            {activeMs?.submissionNote ? (
              <div style={{ fontSize: 13, padding: "8px 10px", borderRadius: 8, background: "var(--wise-surface)", border: "1px solid var(--wise-border)", color: "var(--wise-text)" }}>
                <strong>{tr("Student Note:", "Комментарий студента:")}</strong>{" "}
                {activeMs.submissionNote}
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: "var(--wise-muted)" }}>
                {tr("No written note added by student.", "Студент не оставил текстовый комментарий.")}
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: 12 }}>
              <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
                {tr("Assignments:", "Задания:")} {assignments.length}
              </span>
              {(() => {
                const allChecklist = assignments.flatMap((a) => a.checklistItems || []);
                if (allChecklist.length === 0) return null;
                const done = allChecklist.filter((i) => i.isCompleted).length;
                return (
                  <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                    {tr("Checklist:", "Чек-лист:")} {done}/{allChecklist.length}
                  </span>
                );
              })()}
              {draftLinks.map((lnk, idx) => (
                <a
                  key={`sum-lnk-${idx}`}
                  href={toSafeExternalUrl(lnk.url) || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}
                  style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  <Link2 size={11} /> {lnk.title || lnk.url}
                </a>
              ))}
              {resolvedAttachments.map((doc) => {
                const href = doc.isExternalLink
                  ? doc.externalUrl
                  : documentsApi.getDirectDownloadUrl(doc.documentId);
                return href ? (
                  <a
                    key={`sum-doc-${doc.documentId}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${adminStyles.badge} ${doc.isExternalLink ? adminStyles.badgeBlue : adminStyles.badgeGray}`}
                    style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
                  >
                    {doc.isExternalLink ? <Link2 size={11} /> : <Paperclip size={11} />} {doc.title}
                  </a>
                ) : null;
              })}
            </div>
          </section>
        )}

        {/* 2. ASSIGNMENT CHECKLIST & UNIFIED ASSIGNMENTS */}
        <section
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--wise-muted)" }}>
              2. {tr("Assignments & Checklist", "Задания и чек-лист")} ({assignments.length})
            </strong>
            {canManage && !isApproved && (
              <button
                type="button"
                className={adminStyles.smallButton}
                onClick={() => setShowAssignPanel((p) => !p)}
              >
                <Plus size={13} />
                {showAssignPanel
                  ? tr("Close Builder", "Скрыть")
                  : tr("Attach or Create Assignment", "Прикрепить / создать задание")}
              </button>
            )}
          </div>

          {canManage && showAssignPanel && !isApproved && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                border: "1px solid var(--wise-accent-border, #bfdbfe)",
                background: "var(--wise-surface-alt)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    assignTab === "bank" ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setAssignTab("bank")}
                >
                  <BookOpen size={12} /> {tr("Choose from Task Bank", "Выбрать из банка заданий")}
                </button>
                <button
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    assignTab === "existing" ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setAssignTab("existing")}
                >
                  {tr("Link Existing Assignment", "Привязать существующее")}
                </button>
                <button
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    assignTab === "new" ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setAssignTab("new")}
                >
                  {tr("Create / Customize Assignment", "Создать / настроить задание")}
                </button>
              </div>

              {assignTab === "bank" ? (
                <TaskBankPicker
                  open
                  selectedTemplateId={newTaskForm.templateId || null}
                  onSelect={handleSelectTemplateFromBank}
                />
              ) : assignTab === "existing" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div className={adminStyles.formField}>
                    <label>{tr("Existing Student Assignment", "Существующее задание студента")}</label>
                    <WiseSelect
                      value={selectedExistingId}
                      onChange={setSelectedExistingId}
                      options={[
                        { value: "", label: tr("None selected", "Не выбрано") },
                        ...existingAssignments.map((a) => ({
                          value: a.id,
                          label: a.title,
                          sublabel: `${a.status}${a.deadline ? ` · ${a.deadline}` : ""}`,
                        })),
                      ]}
                    />
                  </div>
                  <div>
                    <button
                      type="button"
                      className={adminStyles.primaryButton}
                      disabled={busy || !selectedExistingId}
                      onClick={handleAttachExistingOrTemplate}
                    >
                      <Plus size={13} />
                      {busy ? tr("Attaching...", "Прикрепление...") : tr("Attach to Milestone", "Прикрепить к этапу")}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCreateNewMilestoneAssignment} className={adminStyles.formStack}>
                  {newTaskForm.templateId && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        padding: "7px 10px",
                        borderRadius: 8,
                        background: "var(--wise-info-bg)",
                        border: "1px solid var(--wise-info-border)",
                        fontSize: 12,
                      }}
                    >
                      <span>
                        {tr("From Task Bank:", "Из банка заданий:")}{" "}
                        <strong>{newTaskForm.sourceTemplateTitle}</strong>
                      </span>
                      <button
                        type="button"
                        className={adminStyles.smallButton}
                        onClick={() =>
                          setNewTaskForm((p) => ({
                            ...p,
                            templateId: "",
                            sourceTemplateTitle: "",
                          }))
                        }
                      >
                        <X size={12} /> {tr("Clear link", "С нуля")}
                      </button>
                    </div>
                  )}
                  <div className={adminStyles.formField}>
                    <label>{tr("Assignment Title *", "Название задания *")}</label>
                    <input
                      required
                      value={newTaskForm.title}
                      onChange={(e) => setNewTaskForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder={tr("e.g., Personal Statement Draft #1", "Например: Черновик эссе №1")}
                    />
                  </div>
                  <div className={adminStyles.formGrid}>
                    <div className={adminStyles.formField}>
                      <label>{tr("Priority", "Приоритет")}</label>
                      <WiseSelect
                        value={newTaskForm.priority}
                        onChange={(v) => setNewTaskForm((p) => ({ ...p, priority: v }))}
                        options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                      />
                    </div>
                    <div className={adminStyles.formField}>
                      <label>{tr("Deadline", "Дедлайн")}</label>
                      <input
                        type="date"
                        value={newTaskForm.deadlineAt || activeMs?.dueDate || ""}
                        onChange={(e) => setNewTaskForm((p) => ({ ...p, deadlineAt: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className={adminStyles.formField}>
                    <label>{tr("Description & Instructions", "Описание и инструкции")}</label>
                    <textarea
                      rows={2}
                      value={newTaskForm.instructions}
                      onChange={(e) => setNewTaskForm((p) => ({ ...p, instructions: e.target.value }))}
                    />
                  </div>
                  <div className={adminStyles.formField}>
                    <label>{tr("Checklist items (one per line)", "Пункты чек-листа (по одному на строку)")}</label>
                    <textarea
                      rows={2}
                      value={newTaskForm.checklistText}
                      onChange={(e) => setNewTaskForm((p) => ({ ...p, checklistText: e.target.value }))}
                      placeholder={tr("Outline main story\nReview word count", "Составить план\nПроверить объём")}
                    />
                  </div>
                  <div>
                    <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
                      <Plus size={13} />
                      {busy ? tr("Creating...", "Создание...") : tr("Create Assignment in Global DB", "Создать задание")}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {loading ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Loading milestone assignments...", "Загрузка заданий этапа...")}
            </p>
          ) : assignments.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No assignments linked to this milestone yet.", "К этому этапу пока не привязаны задания.")}
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {assignments.map((task) => {
                const items = Array.isArray(task.checklistItems) ? task.checklistItems : [];
                return (
                  <div
                    key={task.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: "1px solid var(--wise-border)",
                      background: "var(--wise-surface-alt)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <ClipboardList size={14} color="var(--wise-accent-text)" />
                        <Link
                          href={`${assignmentHrefBase}?assignmentId=${task.id}`}
                          style={{ fontWeight: 700, fontSize: 13.5, color: "var(--wise-accent-text)", textDecoration: "none" }}
                        >
                          {task.title}
                        </Link>
                        <CreatorRoleBadge
                          role={task.creatorRole}
                          name={task.assignedByName}
                          compact
                        />
                        <StatusBadge value={task.status} />
                        {task.deadline && (
                          <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                            {tr("Due", "Срок")}: {task.deadline}
                          </span>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Link
                          href={`${assignmentHrefBase}?assignmentId=${task.id}`}
                          className={adminStyles.smallButton}
                          style={{ textDecoration: "none" }}
                        >
                          <ExternalLink size={12} />
                          {tr("Open", "Открыть")}
                        </Link>
                        {canManage && !isApproved && (
                          <button
                            type="button"
                            className={adminStyles.iconActionBtn}
                            onClick={() => handleDetachAssignment(task.id)}
                            title={tr("Detach from milestone", "Открепить от этапа")}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>

                    {(task.description || task.instructions || task.submissionRequirements) && (
                      <div style={{ fontSize: 12.5, color: "var(--wise-text-secondary)" }}>
                        {task.instructions || task.description}
                        {task.submissionRequirements && (
                          <div style={{ marginTop: 4, fontSize: 12, color: "var(--wise-muted)" }}>
                            <strong>{tr("Required submission:", "Формат сдачи:")}</strong>{" "}
                            {task.submissionRequirements}
                          </div>
                        )}
                      </div>
                    )}

                    {items.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 5, paddingTop: 4 }}>
                        {items.map((item) => (
                          <label
                            key={item.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontSize: 12.5,
                              cursor: isReadOnly || isApproved || isLocked ? "default" : "pointer",
                              color: item.isCompleted ? "var(--wise-muted)" : "var(--wise-text)",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(item.isCompleted)}
                              disabled={
                                isReadOnly ||
                                isApproved ||
                                isLocked ||
                                togglingItemId === item.id
                              }
                              onChange={() => handleToggleChecklistItem(task.id, item)}
                            />
                            <span
                              style={{
                                textDecoration: item.isCompleted ? "line-through" : "none",
                              }}
                            >
                              {item.title}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. RESOURCES & LINKS */}
        <section
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--wise-muted)" }}>
            3. {tr("Resources & Links", "Материалы и ссылки")}
          </strong>

          {draftLinks.length === 0 && resolvedAttachments.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No links or files attached yet.", "Ссылки и файлы пока не прикреплены.")}
            </p>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {draftLinks.map((lnk, idx) => (
                <span
                  key={`ms-lnk-${idx}`}
                  className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Link2 size={11} />
                  <a
                    href={toSafeExternalUrl(lnk.url) || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    {lnk.title || lnk.url}
                  </a>
                  {canEditResources && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftLinks((prev) => prev.filter((_, i) => i !== idx))
                      }
                      style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0 }}
                    >
                      <X size={11} />
                    </button>
                  )}
                </span>
              ))}
              {resolvedAttachments.map((doc) => {
                const href = doc.isExternalLink
                  ? doc.externalUrl
                  : documentsApi.getDirectDownloadUrl(doc.documentId);
                return (
                  <span
                    key={doc.documentId}
                    className={`${adminStyles.badge} ${doc.isExternalLink ? adminStyles.badgeBlue : adminStyles.badgeGray}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                  >
                    {doc.isExternalLink ? <Link2 size={11} /> : <Paperclip size={11} />}
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "inherit", textDecoration: "underline" }}
                      >
                        {doc.title}
                      </a>
                    ) : (
                      <span>{doc.title}</span>
                    )}
                    {canEditResources && (
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedDocIds((prev) =>
                            prev.filter((id) => id !== doc.documentId),
                          )
                        }
                        style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0 }}
                      >
                      <X size={11} />
                    </button>
                  )}
                </span>
                );
              })}
            </div>
          )}

          {canEditResources && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 6 }}>
              <div className={adminStyles.formGrid}>
                <div className={adminStyles.formField}>
                  <label>{tr("Link Label (optional)", "Название ссылки")}</label>
                  <input
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder={tr("e.g. Google Doc", "Например: Google Doc")}
                  />
                </div>
                <div className={adminStyles.formField}>
                  <label>{tr("Shareable Link (URL)", "Ссылка (URL)")}</label>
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
                      <Plus size={13} /> {tr("Add Link", "Добавить")}
                    </button>
                  </div>
                </div>
              </div>
              <div className={styles.inlineInputsRow}>
                <label className={`${adminStyles.secondaryButton} ${styles.uploadBtnLabel}`}>
                  <Upload size={13} />
                  <span>
                    {uploadingFile
                      ? tr("Uploading...", "Загрузка...")
                      : tr("Upload File (max 5 MB)", "Загрузить файл (до 5 МБ)")}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,.rtf,.png,.jpg,.jpeg,.webp"
                    onChange={handleFileUpload}
                    className={styles.hiddenFileInput}
                    disabled={uploadingFile}
                  />
                </label>
                {studentDocs.some((d) => !attachedDocIds.includes(d.id)) && (
                  <div className={styles.docPickerWrap}>
                    <WiseSelect
                      value=""
                      onChange={(docId) => {
                        if (docId) {
                          setAttachedDocIds((prev) =>
                            prev.includes(docId) ? prev : [...prev, docId],
                          );
                        }
                      }}
                      options={[
                        {
                          value: "",
                          label: tr("Attach existing student file...", "Выбрать загруженный файл..."),
                        },
                        ...studentDocs
                          .filter((d) => !attachedDocIds.includes(d.id))
                          .map((d) => ({
                            value: d.id,
                            label: d.title || d.originalFileName || d.id,
                          })),
                      ]}
                    />
                  </div>
                )}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--wise-muted)",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 6,
                }}
              >
                <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  {tr(
                    "Tip: We recommend submitting files through a shareable link whenever possible. This makes it easier for your curator or mentor to access and review your work.",
                    "Совет: по возможности рекомендуем прикреплять работы через общую ссылку (Google Drive, Google Docs, Notion). Это упрощает куратору и ментору доступ и проверку.",
                  )}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* 4. SUBMISSION & CURATOR REVIEW AREA */}
        <section
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface-alt)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--wise-muted)" }}>
            4.{" "}
            {isStudent
              ? tr("Submission Area", "Отправка на проверку")
              : mode === "mentor"
                ? tr("Submission & Mentor Review", "Проверка ментором и статус этапа")
                : tr("Submission & Review", "Проверка и статус этапа")}
          </strong>

          {activeMs?.submissionNote && (
            <div style={{ fontSize: 13, padding: "8px 10px", borderRadius: 8, background: "var(--wise-surface)", border: "1px solid var(--wise-border)" }}>
              <strong>{tr("Student Submission Note:", "Комментарий студента:")}</strong>{" "}
              {activeMs.submissionNote}
              {activeMs.submittedAt && (
                <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 3 }}>
                  {tr("Submitted at", "Отправлено")}: {formatDateTime(activeMs.submittedAt, locale)}
                </div>
              )}
            </div>
          )}

          {isApproved ? (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--wise-success-bg, #ecfdf5)",
                border: "1px solid var(--wise-success-border, #a7f3d0)",
                color: "var(--wise-success-text, #065f46)",
                fontSize: 13,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <ShieldCheck size={16} />
              <span>
                {tr("Milestone approved", "Этап утверждён")}
                {activeMs?.approvedByName ? ` — ${activeMs.approvedByName}` : ""}
                {activeMs?.approvedAt ? ` (${formatDateTime(activeMs.approvedAt, locale)})` : ""}
              </span>
            </div>
          ) : isStudent ? (
            ["SUBMITTED", "UNDER_REVIEW"].includes(rawStatus) ? (
              <div style={{ fontSize: 13, color: "var(--wise-info-text, #1d4ed8)" }}>
                {tr(
                  "Your milestone submission has been sent and is waiting for review.",
                  "Этап отправлен и ожидает проверки.",
                )}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className={adminStyles.formField}>
                  <label>{tr("Submission Note", "Комментарий к отправке")}</label>
                  <textarea
                    rows={2}
                    disabled={!canStudentSubmit}
                    value={submissionNote}
                    onChange={(e) => setSubmissionNote(e.target.value)}
                    placeholder={tr(
                      "Summarize what you completed and link your deliverables...",
                      "Кратко опишите проделанную работу и приложите ссылки...",
                    )}
                  />
                </div>
                <div style={{ fontSize: 12, color: "var(--wise-muted)", padding: "8px 10px", borderRadius: 8, background: "var(--wise-surface)", border: "1px solid var(--wise-border)" }}>
                  <strong>{tr("Included in submission:", "Будет отправлено на проверку:")}</strong>{" "}
                  {draftLinks.length} {tr("link(s)", "ссылок")} · {resolvedAttachments.length} {tr("file(s)", "файл(ов)")} · {assignments.length} {tr("assignment(s)", "заданий")}
                </div>
                {confirmSubmit ? (
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 9,
                      background: "var(--wise-surface)",
                      border: "1px solid var(--wise-accent-border, #bfdbfe)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <span style={{ fontSize: 13 }}>
                      {tr(
                        "Confirm sending this milestone for review?",
                        "Подтвердить отправку этого этапа на проверку?",
                      )}
                    </span>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className={adminStyles.secondaryButton}
                        onClick={() => setConfirmSubmit(false)}
                        disabled={busy}
                      >
                        {tr("Cancel", "Отмена")}
                      </button>
                      <button
                        type="button"
                        className={adminStyles.primaryButton}
                        onClick={handleSubmitMilestone}
                        disabled={busy}
                      >
                        <Send size={13} />
                        {busy ? tr("Submitting...", "Отправка...") : tr("Yes, Submit Milestone", "Да, отправить этап")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      className={adminStyles.primaryButton}
                      disabled={!canStudentSubmit || busy || uploadingFile}
                      onClick={() => setConfirmSubmit(true)}
                    >
                      <Send size={14} />
                      {tr("Submit Milestone", "Отправить этап на проверку")}
                    </button>
                  </div>
                )}
              </div>
            )
          ) : canManage ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className={adminStyles.formField}>
                <label>
                  {mode === "mentor"
                    ? tr("Mentor Review Feedback", "Комментарий ментора")
                    : tr("Review Feedback", "Комментарий проверки")}
                </label>
                <textarea
                  rows={2}
                  value={reviewFeedback}
                  onChange={(e) => setReviewFeedback(e.target.value)}
                  placeholder={tr(
                    "Provide review notes (required when requesting revision)...",
                    "Добавьте комментарий проверки (обязательно при отправке на доработку)...",
                  )}
                />
              </div>

              {confirmDecision ? (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 9,
                    background: "var(--wise-surface)",
                    border: "1px solid var(--wise-border)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {confirmDecision === "APPROVED"
                      ? tr(
                          "Approve this milestone and recalculate goal progress?",
                          "Утвердить этот этап и автоматически пересчитать прогресс цели?",
                        )
                      : confirmDecision === "UNDER_REVIEW"
                        ? tr("Mark milestone as Under Review?", "Перевести этап в статус проверки?")
                        : tr("Request revision from student?", "Отправить этап на доработку студенту?")}
                  </span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className={adminStyles.secondaryButton}
                      onClick={() => setConfirmDecision(null)}
                      disabled={busy}
                    >
                      {tr("Cancel", "Отмена")}
                    </button>
                    <button
                      type="button"
                      className={adminStyles.primaryButton}
                      disabled={busy}
                      onClick={() => handleCuratorDecision(confirmDecision)}
                    >
                      {busy ? tr("Saving...", "Сохранение...") : tr("Confirm", "Подтвердить")}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {rawStatus === "SUBMITTED" && (
                    <button
                      type="button"
                      className={adminStyles.secondaryButton}
                      onClick={() => setConfirmDecision("UNDER_REVIEW")}
                      disabled={busy}
                    >
                      <FileText size={13} />
                      {tr("Start Review", "Взять в проверку")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    onClick={() => setConfirmDecision("APPROVED")}
                    disabled={busy}
                  >
                    <CheckCircle2 size={14} />
                    {tr("Approve Milestone", "Утвердить этап")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    onClick={() => {
                      if (!reviewFeedback.trim()) {
                        setError(
                          tr(
                            "Enter revision feedback above first.",
                            "Сначала введите комментарий для доработки выше.",
                          ),
                        );
                        return;
                      }
                      setConfirmDecision("NEEDS_REVISION");
                    }}
                    disabled={busy}
                  >
                    <RotateCcw size={13} />
                    {tr("Request Revision", "На доработку")}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Read-only view.", "Режим только для чтения.")}
            </p>
          )}
        </section>

        {/* 5. CURATOR FEEDBACK */}
        <section
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--wise-muted)" }}>
            5. {tr("Review Feedback", "Отзыв проверяющего")}
          </strong>
          {activeMs?.curatorFeedback ? (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 13.5, color: "var(--wise-text)" }}>
              <MessageSquare size={15} color="var(--wise-accent-text)" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div>{activeMs.curatorFeedback}</div>
                {(activeMs.reviewedByName || activeMs.reviewedAt) && (
                  <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 4 }}>
                    {[
                      activeMs.reviewedByName,
                      activeMs.reviewedAt ? formatDateTime(activeMs.reviewedAt, locale) : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No review feedback yet.", "Отзыва проверки пока нет.")}
            </p>
          )}
        </section>

        {/* 6. REVIEW HISTORY */}
        <section
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.5, color: "var(--wise-muted)" }}>
            6. {tr("Review History", "История проверок")}
          </strong>
          {reviews.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No submission or review events yet.", "Событий отправки и проверки пока нет.")}
            </p>
          ) : (
            <div className={adminStyles.listStack}>
              {reviews.map((rev) => (
                <div key={rev.id} className={adminStyles.listItem}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <History size={13} color="var(--wise-accent-text)" />
                      <strong style={{ fontSize: 13 }}>{rev.action}</strong>
                      {rev.previousStatus && rev.newStatus && (
                        <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                          {rev.previousStatus} → {rev.newStatus}
                        </span>
                      )}
                    </div>
                    {rev.feedback && (
                      <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--wise-text-secondary)" }}>
                        {rev.feedback}
                      </p>
                    )}
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 3 }}>
                      {[
                        rev.reviewerName || "",
                        rev.createdAt ? formatDateTime(rev.createdAt, locale) : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
