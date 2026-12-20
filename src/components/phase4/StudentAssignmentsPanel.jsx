"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  History,
  Lock,
  MessageSquare,
  Pencil,
  PencilLine,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import AssignmentReviewModal from "../assignments/AssignmentReviewModal";
import AssignmentHistoryModal from "../assignments/AssignmentHistoryModal";
import TaskBankPicker from "../assignments/TaskBankPicker";
import GoalMilestoneLinkFields from "../assignments/GoalMilestoneLinkFields";
import { useLanguage } from "../../i18n/LanguageContext";
import { defaultDatePlusDays } from "../../lib/payloadUtils";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../lib/apiMappers";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import { goalsApi } from "../../lib/services/goalsApi";

/**
 * Reusable live Assignments, Submissions & Reviews panel for Student 360° profiles.
 * RBAC modes:
 * - "admin" | "primary-curator": create, edit, review (approve/under-review/revision), comment, archive
 * - "secondary-curator" | readOnly: strictly read-only (view attempts, review history, comments, history)
 */
export default function StudentAssignmentsPanel({
  studentId,
  mode = "admin",
  readOnly = false,
  onUpdated,
}) {
  const { lang, tr, translateStatus } = useLanguage();
  const locale = lang;
  const isRu = lang === "ru";
  const isReadOnly = readOnly || mode === "secondary-curator";
  const canManage =
    !isReadOnly && (mode === "admin" || mode === "primary-curator" || mode === "mentor");

  const [assignments, setAssignments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showTaskBank, setShowTaskBank] = useState(false);
  const [selectedTemplateTitle, setSelectedTemplateTitle] = useState("");
  const [createLinkMode, setCreateLinkMode] = useState("none");
  const [createNewMilestone, setCreateNewMilestone] = useState({
    title: "",
    description: "",
    dueAt: "",
  });
  const [createForm, setCreateForm] = useState({
    templateId: "",
    title: "",
    description: "",
    instructions: "",
    submissionRequirements: "",
    checklistText: "",
    personalInstruction: "",
    categoryId: "",
    goalId: "",
    milestoneId: "",
    priority: "MEDIUM",
    deadlineAt: defaultDatePlusDays(7),
    allowResubmission: true,
  });

  // Edit modal
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    personalInstruction: "",
    categoryId: "",
    goalId: "",
    milestoneId: "",
    priority: "MEDIUM",
    status: "ASSIGNED",
    currentDeadlineAt: "",
    rescheduleReason: "",
    allowResubmission: true,
  });

  // Review & Submissions modal
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [commentBody, setCommentBody] = useState("");

  // History modal
  const [historyModal, setHistoryModal] = useState(null);

  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const [items, cats, goalsRes] = await Promise.all([
          assignmentsApi.listByStudent(studentId, { signal: controller.signal }),
          assignmentsApi.listCategories({}, { signal: controller.signal }),
          goalsApi.listByStudent(studentId, {}, { signal: controller.signal }),
        ]);
        if (!active || controller.signal.aborted) return;
        setAssignments(items);
        setCategories(cats);
        setGoals(goalsRes.goals || []);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assignments.", "Не удалось загрузить задания."),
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
  }, [studentId, canManage, reloadTick, tr]);

  function notify(text) {
    setFeedback({ type: "success", text });
    reload();
    onUpdated?.();
  }

  function openCreateModal() {
    setModalError("");
    setShowTaskBank(false);
    setSelectedTemplateTitle("");
    setCreateLinkMode("none");
    setCreateNewMilestone({ title: "", description: "", dueAt: "" });
    setCreateForm({
      templateId: "",
      title: "",
      description: "",
      instructions: "",
      submissionRequirements: "",
      checklistText: "",
      personalInstruction: "",
      categoryId: categories[0]?.id || "",
      goalId: "",
      milestoneId: "",
      priority: "MEDIUM",
      deadlineAt: defaultDatePlusDays(7),
      allowResubmission: true,
    });
    setShowCreateModal(true);
  }

  function applyTemplateToCreate(tpl) {
    setSelectedTemplateTitle((isRu && tpl.titleRu) || tpl.title || "");
    setCreateForm((p) => ({
      ...p,
      templateId: tpl.id,
      title: (isRu && tpl.titleRu) || tpl.title || p.title,
      description: (isRu && tpl.descriptionRu) || tpl.description || "",
      instructions: tpl.instructions || "",
      submissionRequirements: tpl.submissionFormat || "",
      checklistText: Array.isArray(tpl.checklist)
        ? tpl.checklist.filter(Boolean).join("\n")
        : "",
      categoryId: tpl.categoryId || p.categoryId,
      priority: tpl.rawPriority || "MEDIUM",
      deadlineAt: defaultDatePlusDays(tpl.defaultDays ?? 7),
    }));
    setShowTaskBank(false);
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!createForm.title.trim() || !createForm.deadlineAt) return;
    if (createLinkMode === "new_milestone" && (!createForm.goalId || !createNewMilestone.title.trim())) {
      setModalError(
        tr(
          "Select a Goal and enter a title for the new Milestone.",
          "Выберите цель и введите название нового этапа.",
        ),
      );
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      const checklist = (createForm.checklistText || "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      const linkPayload =
        createLinkMode === "goal" && createForm.goalId
          ? { goalId: createForm.goalId, milestoneId: undefined }
          : createLinkMode === "milestone" && createForm.goalId && createForm.milestoneId
            ? { goalId: createForm.goalId, milestoneId: createForm.milestoneId }
            : createLinkMode === "new_milestone" &&
                createForm.goalId &&
                createNewMilestone.title.trim()
              ? {
                  goalId: createForm.goalId,
                  milestoneId: undefined,
                  newMilestone: {
                    goalId: createForm.goalId,
                    title: createNewMilestone.title.trim(),
                    description: createNewMilestone.description.trim() || undefined,
                    dueAt: createNewMilestone.dueAt || undefined,
                  },
                }
              : { goalId: undefined, milestoneId: undefined };

      await assignmentsApi.createForStudent(studentId, {
        templateId: createForm.templateId || undefined,
        title: createForm.title,
        description: createForm.description,
        instructions: createForm.instructions,
        submissionRequirements: createForm.submissionRequirements,
        checklist: checklist.length > 0 ? checklist : undefined,
        personalInstruction: createForm.personalInstruction,
        categoryId: createForm.categoryId || undefined,
        priority: createForm.priority,
        deadlineAt: createForm.deadlineAt,
        allowResubmission: createForm.allowResubmission,
        ...linkPayload,
      });
      setShowCreateModal(false);
      notify(tr("Assignment created for student.", "Задание назначено студенту."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not create assignment.", "Ошибка создания."));
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(item) {
    setModalError("");
    setEditForm({
      title: item.title || "",
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      categoryId: item.categoryId || "",
      goalId: item.goalId || "",
      milestoneId: item.milestoneId || "",
      priority: item.rawPriority || "MEDIUM",
      status: item.rawStatus || "ASSIGNED",
      currentDeadlineAt: item.deadline || "",
      rescheduleReason: "",
      allowResubmission: item.allowResubmission !== false,
    });
    setEditTarget(item);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editTarget || !editForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.update(editTarget.id, editForm);
      setEditTarget(null);
      notify(tr("Assignment updated.", "Задание обновлено."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Update failed.", "Ошибка обновления."));
    } finally {
      setBusy(false);
    }
  }

  async function openReviewModal(item) {
    setModalError("");
    setReviewFeedback("");
    setCommentBody("");
    setReviewTarget(item);
    setReviewLoading(true);
    try {
      const detail = await assignmentsApi.getById(item.id);
      setReviewTarget(detail);
    } catch {
      // keep list snapshot if detail fetch fails
    } finally {
      setReviewLoading(false);
    }
  }

  async function handleSubmitReview(decision) {
    if (
      !reviewTarget ||
      !canManage ||
      reviewTarget.rawStatus === "APPROVED" ||
      reviewTarget.status === "APPROVED"
    ) {
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createReview(reviewTarget.id, {
        decision,
        feedback: reviewFeedback,
        submissionId: reviewTarget.latestSubmission?.id,
      });
      setReviewTarget(null);
      setReviewFeedback("");
      notify(
        decision === "APPROVED"
          ? tr("Submission approved.", "Работа одобрена.")
          : decision === "REVISION_REQUIRED"
            ? tr("Revision requested.", "Отправлено на доработку.")
            : tr("Marked as under review.", "Статус обновлён: на проверке."),
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
      reload();
      assignmentsApi.getById(reviewTarget.id).then(setReviewTarget).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function handleAddComment(e) {
    e.preventDefault();
    if (!reviewTarget || !canManage || !commentBody.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.addComment(reviewTarget.id, {
        body: commentBody,
        reviewId: reviewTarget.latestReview?.id,
      });
      setCommentBody("");
      const refreshed = await assignmentsApi.getById(reviewTarget.id);
      setReviewTarget(refreshed);
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(item) {
    setHistoryModal({ item, data: null, loading: true });
    try {
      const data = await assignmentsApi.getHistory(item.id);
      setHistoryModal({ item, data, loading: false });
    } catch {
      setHistoryModal({ item, data: null, loading: false });
    }
  }

  async function handleArchive(item) {
    if (!canManage) return;
    try {
      await assignmentsApi.archive(item.id);
      notify(tr(`Archived "${item.title}".`, `Задание «${item.title}» архивировано.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  if (loading && assignments.length === 0) {
    return (
      <section className={styles.panel}>
        <div className={styles.emptyState}>
          <ClipboardList size={28} />
          <h3>{tr("Loading assignments...", "Загрузка заданий...")}</h3>
        </div>
      </section>
    );
  }

  if (error && assignments.length === 0) {
    return (
      <section className={styles.panel}>
        <div className={styles.emptyState}>
          <h3>{tr("Unable to load assignments", "Не удалось загрузить задания")}</h3>
          <p>{error}</p>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Retry", "Повторить")}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {isReadOnly && (
        <div
          role="note"
          style={{
            padding: "11px 14px",
            borderRadius: 10,
            background: "var(--wise-purple-bg)",
            border: "1px solid var(--wise-purple-border)",
            color: "var(--wise-purple-text)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Lock size={15} />
          <span>
            {tr(
              "Read-Only Mode: Viewing assignments, submissions, and review history only.",
              "Режим только для чтения: просмотр заданий, попыток сдачи и истории проверок.",
            )}
          </span>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          style={{
            padding: "11px 14px",
            borderRadius: 10,
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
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
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Student Assignments & Submissions", "Задания и проверки студента")}</h2>
            <p>
              {tr(
                `${assignments.length} active assignment(s) with preserved submission & review history.`,
                `Активных заданий: ${assignments.length} с сохранением всех версий сдачи и проверок.`,
              )}
            </p>
          </div>
          <div className={styles.rowActions}>
            <button type="button" className={styles.smallButton} onClick={reload}>
              <RefreshCw size={13} /> {tr("Refresh", "Обновить")}
            </button>
            {canManage && (
              <button type="button" className={styles.primaryButton} onClick={openCreateModal}>
                <Plus size={14} /> {tr("Assign Task", "Назначить задание")}
              </button>
            )}
          </div>
        </div>

        {assignments.length === 0 ? (
          <div className={styles.emptyState}>
            <ClipboardList size={28} />
            <h3>{tr("No assignments yet", "Заданий пока нет")}</h3>
            <p>
              {canManage
                ? tr("Assign a task from scratch or a template.", "Назначьте задание вручную или из шаблона.")
                : tr("No assignments have been assigned to this student yet.", "Этому студенту задания ещё не назначены.")}
            </p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {assignments.map((item) => (
              <div key={item.id} className={styles.listItem}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 14 }}>{item.title}</strong>
                    <StatusBadge value={item.status} />
                    <StatusBadge value={item.priority} />
                    {!item.allowResubmission && (
                      <span className={`${styles.badge} ${styles.badgeGray}`}>
                        {tr("Single attempt", "1 попытка")}
                      </span>
                    )}
                  </div>
                  {(item.personalInstruction || item.description) && (
                    <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--wise-text-secondary)" }}>
                      {item.personalInstruction || item.description}
                    </p>
                  )}
                  <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 4 }}>
                    {[
                      item.category,
                      `${tr("Due", "Срок")}: ${item.deadline || "—"}`,
                      `${item.submissions.length} ${tr("attempt(s)", "попыт.")}`,
                      item.reviews.length > 0
                        ? `${item.reviews.length} ${tr("review(s)", "провер.")}`
                        : "",
                      item.goalTitle ? `${tr("Goal", "Цель")}: ${item.goalTitle}` : "",
                      item.milestoneTitle ? `${tr("Milestone", "Этап")}: ${item.milestoneTitle}` : "",
                      item.submittedDate ? `${tr("Submitted", "Сдано")}: ${item.submittedDate}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>

                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => openReviewModal(item)}
                  >
                    <MessageSquare size={12} />
                    {canManage ? tr("Review", "Проверить") : tr("Inspect", "Просмотр")}
                  </button>
                  <button
                    type="button"
                    className={styles.iconActionBtn}
                    onClick={() => openHistory(item)}
                    title={tr("History", "История")}
                  >
                    <History size={13} />
                  </button>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => openEditModal(item)}
                        title={tr("Edit", "Редактировать")}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleArchive(item)}
                        title={tr("Archive", "Архивировать")}
                      >
                        <Archive size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create Assignment Modal */}
      {showCreateModal && (
        <Modal
          title={tr("Assign Task to Student", "Назначить задание студенту")}
          onClose={() => setShowCreateModal(false)}
          maxWidth={720}
        >
          <form className={styles.formStack} onSubmit={handleCreateSubmit}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}

            {/* Unified Task Bank Picker Bar */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                padding: "9px 12px",
                borderRadius: 10,
                background: createForm.templateId ? "var(--wise-info-bg)" : "var(--wise-surface-alt)",
                border: createForm.templateId
                  ? "1px solid var(--wise-info-border)"
                  : "1px solid var(--wise-border)",
              }}
            >
              <span style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
                {createForm.templateId ? (
                  <>
                    <BookOpen size={14} color="var(--wise-info-text)" />
                    {tr("From Task Bank:", "Из банка заданий:")}{" "}
                    <strong>{selectedTemplateTitle}</strong>
                  </>
                ) : (
                  <>
                    <PencilLine size={14} color="var(--wise-muted)" />
                    {tr("Creating from scratch", "Новое задание с нуля")}
                  </>
                )}
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={showTaskBank ? styles.primaryButton : styles.smallButton}
                  onClick={() => setShowTaskBank((p) => !p)}
                >
                  <BookOpen size={13} />
                  {showTaskBank
                    ? tr("Hide Task Bank", "Скрыть банк")
                    : tr("Choose from Task Bank", "Выбрать из банка заданий")}
                </button>
                {createForm.templateId && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => {
                      setSelectedTemplateTitle("");
                      setCreateForm((p) => ({ ...p, templateId: "" }));
                    }}
                  >
                    <X size={13} /> {tr("Custom", "С нуля")}
                  </button>
                )}
              </div>
            </div>

            {showTaskBank && (
              <TaskBankPicker
                open={showTaskBank}
                selectedTemplateId={createForm.templateId || null}
                onSelect={applyTemplateToCreate}
                onClose={() => setShowTaskBank(false)}
              />
            )}

            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={createForm.title}
                onChange={(e) => setCreateForm((p) => ({ ...p, title: e.target.value }))}
                placeholder={tr("e.g. Personal Statement Draft 1", "Напр.: Черновик Personal Statement")}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <WiseSelect
                  value={createForm.categoryId}
                  onChange={(val) => setCreateForm((p) => ({ ...p, categoryId: val }))}
                  options={[
                    { value: "", label: tr("General", "Общая") },
                    ...categories.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <WiseSelect
                  value={createForm.priority}
                  onChange={(val) => setCreateForm((p) => ({ ...p, priority: val }))}
                  options={PRIORITY_OPTIONS.map((o) => ({
                    value: o.value,
                    label: translateStatus(o.label),
                  }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Due Date *", "Дедлайн *")}</label>
                <input
                  type="date"
                  required
                  value={createForm.deadlineAt}
                  onChange={(e) => setCreateForm((p) => ({ ...p, deadlineAt: e.target.value }))}
                />
              </div>
            </div>

            {/* Flexible 4-way Goal & Milestone linkage */}
            <GoalMilestoneLinkFields
              goals={goals}
              linkMode={createLinkMode}
              onLinkModeChange={setCreateLinkMode}
              goalId={createForm.goalId}
              onGoalIdChange={(val) =>
                setCreateForm((p) => ({ ...p, goalId: val, milestoneId: "" }))
              }
              milestoneId={createForm.milestoneId}
              onMilestoneIdChange={(val) =>
                setCreateForm((p) => ({ ...p, milestoneId: val }))
              }
              newMilestone={createNewMilestone}
              onNewMilestoneChange={setCreateNewMilestone}
              allowNewMilestone
            />

            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={2}
                value={createForm.description}
                onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Instructions (optional)", "Инструкции (опционально)")}</label>
                <textarea
                  rows={2}
                  value={createForm.instructions}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, instructions: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Checklist (one per line)", "Чек-лист (по пункту на строку)")}</label>
                <textarea
                  rows={2}
                  value={createForm.checklistText}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, checklistText: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Personal Instruction", "Персональная инструкция")}</label>
              <textarea
                rows={2}
                value={createForm.personalInstruction}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, personalInstruction: e.target.value }))
                }
              />
            </div>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={createForm.allowResubmission}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, allowResubmission: e.target.checked }))
                }
              />
              {tr("Allow student resubmissions", "Разрешить пересдачу студентом")}
            </label>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowCreateModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Creating...", "Создание...") : tr("Assign Task", "Назначить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Assignment Modal */}
      {editTarget && (
        <Modal
          title={tr("Edit Student Assignment", "Редактировать задание")}
          onClose={() => setEditTarget(null)}
          maxWidth={580}
        >
          <form className={styles.formStack} onSubmit={handleEditSubmit}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={editForm.title}
                onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Due Date", "Дедлайн")}</label>
                <input
                  type="date"
                  value={editForm.currentDeadlineAt}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, currentDeadlineAt: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={editForm.status}
                  onChange={(val) => setEditForm((p) => ({ ...p, status: val }))}
                  options={ASSIGNMENT_STATUS_OPTIONS.map((o) => ({
                    value: o.value,
                    label: translateStatus(o.label),
                  }))}
                />
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Linked Goal", "Связанная цель")}</label>
                <WiseSelect
                  value={editForm.goalId}
                  onChange={(val) =>
                    setEditForm((p) => ({ ...p, goalId: val, milestoneId: "" }))
                  }
                  options={[
                    { value: "", label: tr("No linked goal", "Без привязки к цели") },
                    ...goals.map((g) => ({ value: g.id, label: g.title })),
                  ]}
                />
              </div>
              {editForm.goalId && (
                <div className={styles.formField}>
                  <label>{tr("Linked Milestone", "Связанный этап")}</label>
                  <WiseSelect
                    value={editForm.milestoneId}
                    onChange={(val) =>
                      setEditForm((p) => ({ ...p, milestoneId: val }))
                    }
                    options={[
                      { value: "", label: tr("No specific milestone", "Без этапа") },
                      ...(goals.find((g) => g.id === editForm.goalId)?.milestones || []).map(
                        (m) => ({ value: m.id, label: m.title }),
                      ),
                    ]}
                  />
                </div>
              )}
            </div>
            <div className={styles.formField}>
              <label>{tr("Deadline Change Reason (if rescheduled)", "Причина переноса срока")}</label>
              <input
                value={editForm.rescheduleReason}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, rescheduleReason: e.target.value }))
                }
                placeholder={tr("Optional audit note", "Необязательное пояснение")}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Personal Instruction", "Персональная инструкция")}</label>
              <textarea
                rows={3}
                value={editForm.personalInstruction}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, personalInstruction: e.target.value }))
                }
              />
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={editForm.allowResubmission}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, allowResubmission: e.target.checked }))
                }
              />
              {tr("Allow resubmissions", "Разрешить пересдачу")}
            </label>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Review, Submissions & Comments Modal */}
      {reviewTarget && (
        <AssignmentReviewModal
          target={reviewTarget}
          subtitle={`${tr("Due", "Срок")}: ${reviewTarget.deadline || "—"} · ${translateStatus(reviewTarget.status)}`}
          onClose={() => setReviewTarget(null)}
          canReview={canManage}
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          refreshing={reviewLoading}
          feedbackPlaceholder={tr(
            "Provide detailed feedback or revision instructions...",
            "Укажите подробный отзыв или правки...",
          )}
          underReviewLabel={tr("Mark Under Review", "На проверке")}
          commentPlaceholder={tr("Add a comment...", "Добавить комментарий...")}
          onReviewDecision={handleSubmitReview}
          onPostComment={handleAddComment}
          locale={locale}
          tr={tr}
        />
      )}

      {/* History Modal */}
      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}
    </div>
  );
}
