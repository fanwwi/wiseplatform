"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Eye,
  History,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Target,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  GOAL_STAGE_OPTIONS,
  GOAL_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../lib/apiMappers";
import { goalsApi } from "../../lib/services/goalsApi";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import MilestoneAttachmentsBar from "../goals/MilestoneAttachmentsBar";
import MilestoneDetailModal from "../goals/MilestoneDetailModal";
import MilestoneEditorModal from "../goals/MilestoneEditorModal";
import TaskBankPicker from "../assignments/TaskBankPicker";
import goalStyles from "../goals/GoalsWorkspace.module.css";

const emptyGoalForm = {
  title: "",
  description: "",
  category: "",
  stage: "DISCOVERY",
  priority: "MEDIUM",
  weight: 20,
  targetDate: "",
  status: "NOT_STARTED",
  requireSequential: false,
  completionCriteria: "",
  notes: "",
  milestonesDraft: [],
};

/**
 * Live Goals & Milestones panel connected to /api/v1/goals/*.
 * RBAC modes:
 * - "admin" | "primary-curator": create, edit, milestones CRUD, approve/revision review, archive
 * - "student": update draft progress & submit for review (never self-approves)
 * - "secondary-curator": strictly read-only
 */
export default function StudentGoalsPanel({
  studentId,
  mode = "admin",
  readOnly = false,
  initialGoalId = "",
  initialMilestoneId = "",
  onProgressChanged,
}) {
  const { lang, tr } = useLanguage();
  const locale = lang;
  const isReadOnly = readOnly || mode === "secondary-curator";
  const canManage =
    !isReadOnly && (mode === "admin" || mode === "primary-curator" || mode === "mentor");
  const isStudent = !isReadOnly && mode === "student";

  const [goals, setGoals] = useState([]);
  const [weightedProgress, setWeightedProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Create/Edit goal modal (Admin & Primary Curator)
  const [goalModal, setGoalModal] = useState(null); // { editing: null | goal }
  const [goalForm, setGoalForm] = useState(emptyGoalForm);

  // Review modal (Admin & Primary Curator)
  const [reviewModal, setReviewModal] = useState(null); // { goal, decision }
  const [reviewFeedback, setReviewFeedback] = useState("");

  // Milestone add / edit modal & full 6-section Milestone Detail modal
  const [milestoneEditor, setMilestoneEditor] = useState(null); // { goal, milestone: null | milestone }
  const [milestoneDetail, setMilestoneDetail] = useState(null); // { goal, milestone }
  const deepLinkHandledRef = useRef(false);

  // Attach assignment to milestone modal
  const [attachTaskModal, setAttachTaskModal] = useState(null); // { goal, milestone }
  const [showAttachTaskBank, setShowAttachTaskBank] = useState(false);
  const [pickingGoalMsBankIdx, setPickingGoalMsBankIdx] = useState(null);
  const [taskForm, setTaskForm] = useState({
    templateId: "",
    sourceTemplateTitle: "",
    title: "",
    description: "",
    instructions: "",
    categoryId: "",
    priority: "MEDIUM",
    deadlineAt: "",
  });

  // Student progress modal
  const [studentProgressModal, setStudentProgressModal] = useState(null);
  const [draftNote, setDraftNote] = useState("");

  // Goal history modal
  const [historyModal, setHistoryModal] = useState(null);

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
    if (!studentId) return;
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const res = await goalsApi.listByStudent(
          studentId,
          { includeArchived: false },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setGoals(res.goals);
        setWeightedProgress(res.weightedProgressPercent);
        setError("");
        if (!deepLinkHandledRef.current && initialGoalId && initialMilestoneId) {
          const matchedGoal = res.goals.find((g) => g.id === initialGoalId);
          const matchedMs = matchedGoal?.milestones?.find(
            (m) => m.id === initialMilestoneId,
          );
          if (matchedGoal && matchedMs) {
            setMilestoneDetail({ goal: matchedGoal, milestone: matchedMs });
            deepLinkHandledRef.current = true;
          }
        }
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load goals.", "Не удалось загрузить цели."),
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
  }, [studentId, reloadTick, initialGoalId, initialMilestoneId, tr]);

  function notify(text) {
    setFeedback({ type: "success", text });
    reload();
    if (typeof onProgressChanged === "function") onProgressChanged();
  }

  function openCreateGoal() {
    setModalError("");
    setGoalForm(emptyGoalForm);
    setGoalModal({ editing: null });
  }

  function openEditGoal(goal) {
    setModalError("");
    setGoalForm({
      title: goal.title || "",
      description: goal.description || "",
      category: goal.category || "",
      stage: goal.rawStage || "DISCOVERY",
      priority: goal.rawPriority || "MEDIUM",
      weight: goal.weight ?? 20,
      targetDate: goal.targetDate || "",
      status: goal.rawStatus === "COMPLETED" ? "READY_FOR_REVIEW" : goal.rawStatus || "IN_PROGRESS",
      requireSequential: Boolean(goal.requireSequential),
      completionCriteria: goal.completionCriteria || "",
      notes: goal.notes || "",
      milestonesDraft: [],
    });
    setGoalModal({ editing: goal });
  }

  async function saveGoal(e) {
    e.preventDefault();
    if (!goalForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      if (goalModal?.editing) {
        await goalsApi.update(goalModal.editing.id, {
          title: goalForm.title,
          description: goalForm.description,
          category: goalForm.category,
          stage: goalForm.stage,
          priority: goalForm.priority,
          weight: Number(goalForm.weight),
          targetDate: goalForm.targetDate,
          status:
            goalModal.editing.rawStatus === "COMPLETED"
              ? undefined
              : goalForm.status,
          requireSequential: Boolean(goalForm.requireSequential),
          completionCriteria: goalForm.completionCriteria,
          notes: goalForm.notes,
        });
        setGoalModal(null);
        notify(tr("Goal updated.", "Цель обновлена."));
      } else {
        const milestones = (goalForm.milestonesDraft || [])
          .filter((m) => String(m?.title || "").trim().length > 0)
          .map((m, idx) => {
            const safeLink = m.linkUrl ? toSafeExternalUrl(m.linkUrl) : null;
            return {
              title: String(m.title).trim(),
              description: m.description ? String(m.description).trim() : undefined,
              dueAt: m.dueAt || undefined,
              isCompleted: Boolean(m.isCompleted),
              ...(safeLink ? { links: [{ title: safeLink, url: safeLink }] } : {}),
              sortOrder: idx,
              newAssignments: [
                {
                  ...(m.templateId ? { templateId: m.templateId } : {}),
                  title: String(m.taskTitle || m.title).trim(),
                  description: m.description ? String(m.description).trim() : undefined,
                  deadlineAt: m.dueAt || goalForm.targetDate || undefined,
                  priority: goalForm.priority || "MEDIUM",
                },
              ],
            };
          });

        await goalsApi.create(studentId, {
          title: goalForm.title,
          description: goalForm.description,
          category: goalForm.category,
          stage: goalForm.stage,
          priority: goalForm.priority,
          weight: Number(goalForm.weight),
          targetDate: goalForm.targetDate,
          requireSequential: Boolean(goalForm.requireSequential),
          completionCriteria: goalForm.completionCriteria,
          notes: goalForm.notes,
          milestones,
        });
        setGoalModal(null);
        notify(tr("Goal created.", "Цель создана."));
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not save goal.", "Ошибка сохранения цели."));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveGoal(goal) {
    try {
      await goalsApi.archive(goal.id);
      notify(tr(`Archived goal "${goal.title}".`, `Цель «${goal.title}» архивирована.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function submitReviewDecision(e) {
    e.preventDefault();
    if (!reviewModal || reviewModal.goal.rawStatus === "COMPLETED") return;
    setBusy(true);
    setModalError("");
    try {
      await goalsApi.review(reviewModal.goal.id, {
        decision: reviewModal.decision,
        feedback: reviewFeedback,
      });
      setReviewModal(null);
      setReviewFeedback("");
      notify(
        reviewModal.decision === "APPROVED"
          ? tr("Goal approved and weighted progress recalculated.", "Цель утверждена, прогресс пересчитан.")
          : tr("Revision requested with feedback.", "Запрошена доработка с комментарием."),
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Review failed.", "Ошибка проверки."));
      reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMilestone(goal, milestone) {
    if ((!canManage && !isStudent) || goal.rawStatus === "COMPLETED") return;
    try {
      await goalsApi.updateMilestone(goal.id, milestone.id, {
        isCompleted: !milestone.isCompleted,
      });
      reload();
      if (typeof onProgressChanged === "function") onProgressChanged();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  function openAttachTaskModal(goal, milestone) {
    setModalError("");
    setTaskForm({
      title: "",
      description: "",
      priority: "MEDIUM",
      deadlineAt: milestone.dueDate || goal.targetDate || "",
    });
    setAttachTaskModal({ goal, milestone });
  }

  async function handleAttachTask(e) {
    e.preventDefault();
    if (!attachTaskModal || !taskForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createForStudent(studentId, {
        goalId: attachTaskModal.goal.id,
        milestoneId: attachTaskModal.milestone.id,
        templateId: taskForm.templateId || undefined,
        categoryId: taskForm.categoryId || undefined,
        title: taskForm.title,
        description: taskForm.description || undefined,
        instructions: taskForm.instructions || undefined,
        priority: taskForm.priority,
        deadlineAt: taskForm.deadlineAt || undefined,
      });
      setAttachTaskModal(null);
      setShowAttachTaskBank(false);
      notify(tr("Assignment attached to milestone.", "Задание прикреплено к этапу."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveMilestone(goal, milestone) {
    if (!canManage) return;
    try {
      await goalsApi.archiveMilestone(goal.id, milestone.id);
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  function openStudentProgress(goal) {
    setModalError("");
    setDraftNote(goal.studentProgressNote || "");
    setStudentProgressModal(goal);
  }

  async function saveStudentProgress(e) {
    e.preventDefault();
    if (!studentProgressModal) return;
    setBusy(true);
    setModalError("");
    try {
      await goalsApi.updateStudentProgress(studentProgressModal.id, {
        studentProgressNote: draftNote,
      });
      setStudentProgressModal(null);
      notify(tr("Progress note saved.", "Комментарий о прогрессе сохранён."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitGoalForReview(goal) {
    try {
      await goalsApi.submitForReview(goal.id, {
        studentProgressNote: goal.studentProgressNote || undefined,
      });
      notify(
        tr(
          `Submitted "${goal.title}" for review.`,
          `Цель «${goal.title}» отправлена на проверку.`,
        ),
      );
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function openHistory(goal) {
    setHistoryModal({ goal, items: [], loading: true });
    try {
      const items = await goalsApi.getHistory(goal.id);
      setHistoryModal({ goal, items, loading: false });
    } catch {
      setHistoryModal({ goal, items: [], loading: false });
    }
  }

  if (loading && goals.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <Target size={28} />
          <h3>{tr("Loading goals...", "Загрузка целей...")}</h3>
        </div>
      </div>
    );
  }

  if (error && goals.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <h3>{tr("Could not load goals", "Ошибка загрузки целей")}</h3>
          <p>{error}</p>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} />
            {tr("Retry", "Повторить")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {isReadOnly && (
        <div
          style={{
            padding: "11px 15px",
            borderRadius: 11,
            background: "var(--wise-surface-alt)",
            border: "1px solid var(--wise-border)",
            color: "var(--wise-text-secondary)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Lock size={14} />
          {mode === "secondary-curator"
            ? tr(
                "Secondary Curator view: goals and milestones are read-only.",
                "Режим второго куратора: цели и этапы доступны только для чтения.",
              )
            : tr(
                "Read-only view: goals and milestones cannot be modified.",
                "Режим только для чтения: цели и этапы недоступны для редактирования.",
              )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          style={{
            padding: "11px 15px",
            borderRadius: 11,
            fontSize: 13.5,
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

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Weighted Goals & Milestones", "Цели и этапы поступления")}</h2>
            <p>
              {tr(
                `Weighted confirmed progress: ${weightedProgress}% (${goals.filter((g) => g.rawStatus === "COMPLETED").length} of ${goals.length} goals approved).`,
                `Подтверждённый взвешенный прогресс: ${weightedProgress}% (утверждено ${goals.filter((g) => g.rawStatus === "COMPLETED").length} из ${goals.length}).`,
              )}
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={openCreateGoal}
            >
              <Plus size={14} />
              {tr("Add goal", "Добавить цель")}
            </button>
          )}
        </div>

        <div className={styles.progressMiniWrap} style={{ marginBottom: 18 }}>
          <div className={styles.progressMiniTrack} style={{ height: 9 }}>
            <div
              className={styles.progressMiniFill}
              style={{ width: `${weightedProgress}%` }}
            />
          </div>
          <span className={styles.progressMiniLabel} style={{ fontWeight: 700 }}>
            {weightedProgress}%
          </span>
        </div>

        {goals.length === 0 ? (
          <div className={styles.emptyState}>
            <Target size={26} />
            <h3>{tr("No goals yet", "Целей пока нет")}</h3>
            <p>
              {canManage
                ? tr("Create the first weighted admission goal for this student.", "Создайте первую взвешенную цель поступления.")
                : tr("Your curator or mentor will configure your admission goals and milestones.", "Ваш куратор или ментор настроит цели и план поступления.")}
            </p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {goals.map((goal) => {
              const goalCanManage = canManage && goal.canManage !== false;
              return (
              <div
                key={goal.id}
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: "1px solid var(--wise-border)",
                  background: "var(--wise-surface-alt)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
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
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 15, color: "var(--wise-navy)" }}>{goal.title}</strong>
                      <CreatorRoleBadge
                        role={goal.creatorRole || goal.ownerRole}
                        name={goal.createdByName}
                        compact
                      />
                      <StatusBadge value={goal.status} />
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>{goal.stage}</span>
                      <span className={`${styles.badge} ${styles.badgeGray}`}>
                        {tr("Weight", "Вес")}: {goal.weight}
                      </span>
                      <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>v{goal.planVersion}</span>
                    </div>
                    {goal.description && (
                      <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                        {goal.description}
                      </p>
                    )}
                    <div style={{ marginTop: 6, fontSize: 12, color: "var(--wise-muted)", display: "flex", gap: 14, flexWrap: "wrap" }}>
                      <span>{tr("Priority", "Приоритет")}: {goal.priority}</span>
                      {goal.targetDate && <span>{tr("Target", "Срок")}: {goal.targetDate}</span>}
                      <span>{tr("Draft progress", "Черновой прогресс")}: {goal.progress}%</span>
                      {goal.confirmedByName && (
                        <span style={{ color: "var(--wise-success-text)", fontWeight: 600 }}>
                          {tr("Approved by", "Подтверждено")}: {goal.confirmedByName}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.rowActions} style={{ flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => openHistory(goal)}
                    >
                      <History size={13} />
                      {tr("History", "История")}
                    </button>

                    {isStudent && goal.rawStatus !== "COMPLETED" && (
                      <>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => openStudentProgress(goal)}
                        >
                          <Pencil size={13} />
                          {tr("Update progress", "Обновить прогресс")}
                        </button>
                        {goal.rawStatus !== "READY_FOR_REVIEW" && (
                          <button
                            type="button"
                            className={styles.primaryButton}
                            style={{ padding: "6px 12px", fontSize: 12.5 }}
                            onClick={() => handleSubmitGoalForReview(goal)}
                          >
                            <Send size={13} />
                            {tr("Submit for review", "На проверку")}
                          </button>
                        )}
                      </>
                    )}

                    {goalCanManage ? (
                      <>
                        {goal.rawStatus !== "COMPLETED" && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setModalError("");
                              setReviewFeedback("");
                              setReviewModal({ goal, decision: "APPROVED" });
                            }}
                          >
                            <CheckCircle2 size={13} color="var(--wise-success-text)" />
                            {tr("Approve", "Утвердить")}
                          </button>
                        )}
                        {goal.rawStatus === "READY_FOR_REVIEW" && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setModalError("");
                              setReviewFeedback("");
                              setReviewModal({ goal, decision: "REVISION_REQUIRED" });
                            }}
                          >
                            <RotateCcw size={13} color="var(--wise-warning-text)" />
                            {tr("Request revision", "На доработку")}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => openEditGoal(goal)}
                          title={tr("Edit goal", "Редактировать")}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleArchiveGoal(goal)}
                          title={tr("Archive goal", "Архивировать")}
                        >
                          <Archive size={14} />
                        </button>
                      </>
                    ) : canManage ? (
                      <span
                        className={`${styles.badge} ${styles.badgeGray}`}
                        title={tr(
                          "Owned by another professional (read-only)",
                          "Принадлежит другому специалисту (только чтение)",
                        )}
                      >
                        <Lock size={11} /> {tr("Read-only", "Только чтение")}
                      </span>
                    ) : null}
                  </div>
                </div>

                {goal.studentProgressNote && (
                  <div style={{ fontSize: 12.5, padding: "8px 11px", borderRadius: 8, background: "var(--wise-neutral-bg)", color: "var(--wise-text)" }}>
                    <strong>{tr("Student note:", "Комментарий студента:")}</strong> {goal.studentProgressNote}
                  </div>
                )}

                {goal.curatorFeedback && (
                  <div style={{ fontSize: 12.5, padding: "8px 11px", borderRadius: 8, background: "var(--wise-info-bg)", border: "1px solid var(--wise-info-border)", color: "var(--wise-info-text)" }}>
                    <strong>{tr("Review feedback:", "Отзыв проверки:")}</strong> {goal.curatorFeedback}
                  </div>
                )}

                {/* Milestones */}
                <div style={{ borderTop: "1px solid var(--wise-border)", paddingTop: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--wise-text-secondary)", textTransform: "uppercase" }}>
                      {tr("Milestones", "Этапы")} ({goal.milestones.filter((m) => m.completed).length}/{goal.milestones.length})
                    </span>
                    {goalCanManage && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() =>
                          setMilestoneEditor({ goal, milestone: null })
                        }
                      >
                        <Plus size={12} />
                        {tr("Add milestone", "Добавить этап")}
                      </button>
                    )}
                  </div>

                  {goal.milestones.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)" }}>
                      {tr("No milestones yet.", "Этапов пока нет.")}
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {goal.milestones.map((m) => {
                        const isMsApproved = m.rawStatus === "APPROVED" || m.completed;
                        const canToggleStep =
                          goalCanManage &&
                          goal.rawStatus !== "COMPLETED" &&
                          !isMsApproved &&
                          !m.isLocked;
                        const canEditStepResources =
                          (goalCanManage || isStudent) &&
                          goal.rawStatus !== "COMPLETED" &&
                          !isMsApproved &&
                          !m.isLocked;
                        return (
                          <div
                            key={m.id}
                            style={{
                              border: "1px solid var(--wise-border, #e2e8f0)",
                              borderRadius: 10,
                              padding: "10px 12px",
                              background: "var(--wise-surface-alt, #f8fafc)",
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                fontSize: 13,
                                flexWrap: "wrap",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, flexWrap: "wrap" }}>
                                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: canToggleStep ? "pointer" : "default" }}>
                                  <input
                                    type="checkbox"
                                    checked={isMsApproved}
                                    disabled={!canToggleStep}
                                    onChange={() => handleToggleMilestone(goal, m)}
                                  />
                                  <span
                                    style={{
                                      textDecoration: isMsApproved ? "line-through" : "none",
                                      color: isMsApproved ? "var(--wise-muted-2, #94a3b8)" : "var(--wise-text, #111c33)",
                                      fontWeight: 600,
                                    }}
                                  >
                                    {m.title}
                                  </span>
                                </label>
                                <StatusBadge value={m.status || "Not Started"} />
                                {m.isLocked && (
                                  <span className={`${styles.badge} ${styles.badgeGray}`}>
                                    <Lock size={10} /> {tr("Locked", "Заблокирован")}
                                  </span>
                                )}
                                {m.dueDate && (
                                  <span style={{ fontSize: 11.5, color: "var(--wise-muted, #64748b)" }}>
                                    ({m.dueDate})
                                  </span>
                                )}
                              </div>
                              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  className={
                                    canManage && ["SUBMITTED", "UNDER_REVIEW"].includes(m.rawStatus)
                                      ? styles.primaryButton
                                      : styles.smallButton
                                  }
                                  style={
                                    canManage && ["SUBMITTED", "UNDER_REVIEW"].includes(m.rawStatus)
                                      ? { padding: "5px 11px", fontSize: 12 }
                                      : undefined
                                  }
                                  onClick={() => setMilestoneDetail({ goal, milestone: m })}
                                  title={tr("Open milestone workspace, checklist & review", "Открыть этап, чек-лист и проверку")}
                                >
                                  <Eye size={12} />{" "}
                                  {isStudent
                                    ? m.rawStatus === "NEEDS_REVISION"
                                      ? tr("Revise & Resubmit", "Доработать")
                                      : tr("Open / Submit", "Открыть / Сдать")
                                    : canManage && ["SUBMITTED", "UNDER_REVIEW"].includes(m.rawStatus)
                                      ? tr("Review Submission", "Проверить работу")
                                      : tr("Details", "Детали")}
                                </button>
                                {canEditStepResources && canManage && (
                                  <button
                                    type="button"
                                    className={styles.smallButton}
                                    onClick={() =>
                                      setMilestoneEditor({ goal, milestone: m })
                                    }
                                    title={tr("Edit milestone settings", "Редактировать настройки этапа")}
                                  >
                                    <Pencil size={12} /> {tr("Edit", "Изменить")}
                                  </button>
                                )}
                                {canManage && (
                                  <>
                                    <button
                                      type="button"
                                      className={styles.smallButton}
                                      onClick={() => openAttachTaskModal(goal, m)}
                                      title={tr("Attach assignment to this step", "Прикрепить задание к этапу")}
                                    >
                                      <ClipboardList size={12} /> {tr("Add Task", "Задание")}
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.iconActionBtn}
                                      onClick={() => handleArchiveMilestone(goal, m)}
                                      title={tr("Remove milestone", "Удалить этап")}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                            {m.description && (
                              <p style={{ margin: "0 0 0 24px", fontSize: 12.5, color: "var(--wise-muted, #475569)" }}>
                                {m.description}
                              </p>
                            )}
                            {(m.submittedAt ||
                              m.submissionNote ||
                              ["SUBMITTED", "UNDER_REVIEW", "NEEDS_REVISION"].includes(m.rawStatus)) && (
                              <div className={goalStyles.curatorSubmissionCompact}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                  <strong style={{ color: "var(--wise-navy)" }}>
                                    {tr("Submitted by student:", "Отправлено студентом:")}
                                  </strong>
                                  <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                                    {[
                                      m.submittedDate ? `${tr("Date", "Дата")}: ${m.submittedDate}` : "",
                                      m.links?.length ? `${m.links.length} ${tr("link(s)", "ссыл.")}` : "",
                                      m.attachments?.length ? `${m.attachments.length} ${tr("file(s)", "файл.")}` : "",
                                      m.assignments?.length ? `${m.assignments.length} ${tr("task(s)", "задан.")}` : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                </div>
                                {m.submissionNote && (
                                  <div style={{ color: "var(--wise-text)" }}>
                                    “{m.submissionNote}”
                                  </div>
                                )}
                              </div>
                            )}
                            {m.curatorFeedback && (
                              <div
                                style={{
                                  marginLeft: 24,
                                  fontSize: 12,
                                  padding: "6px 10px",
                                  borderRadius: 8,
                                  background: m.rawStatus === "NEEDS_REVISION" ? "var(--wise-warning-bg, #fffbeb)" : "var(--wise-info-bg)",
                                  border: "1px solid var(--wise-border)",
                                  color: m.rawStatus === "NEEDS_REVISION" ? "var(--wise-warning-text, #92400e)" : "var(--wise-info-text)",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                <MessageSquare size={12} />
                                <span>
                                  <strong>{tr("Feedback:", "Отзыв:")}</strong> {m.curatorFeedback}
                                </span>
                              </div>
                            )}
                            <MilestoneAttachmentsBar milestone={m} tr={tr} />
                          {Array.isArray(m.assignments) && m.assignments.length > 0 && (
                            <div style={{ marginLeft: 24, display: "flex", flexDirection: "column", gap: 4 }}>
                              {m.assignments.map((task) => (
                                <div
                                  key={task.id}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    padding: "5px 8px",
                                    borderRadius: 8,
                                    background: "var(--wise-surface, #ffffff)",
                                    border: "1px solid var(--wise-border, #e2e8f0)",
                                    fontSize: 12,
                                  }}
                                >
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600, flexWrap: "wrap" }}>
                                    <ClipboardList size={12} />
                                    {task.title}
                                    <CreatorRoleBadge
                                      role={task.creatorRole}
                                      name={task.assignedByName}
                                      compact
                                    />
                                  </span>
                                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                    {task.deadline && (
                                      <span style={{ color: "var(--wise-muted, #64748b)" }}>{task.deadline}</span>
                                    )}
                                    <StatusBadge value={task.status} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          </div>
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

      {/* Create / Edit Goal Modal */}
      {goalModal && (
        <Modal
          title={
            goalModal.editing
              ? tr("Edit Goal", "Редактировать цель")
              : tr("Create Weighted Goal", "Создать взвешенную цель")
          }
          onClose={() => setGoalModal(null)}
        >
          <form className={styles.formStack} onSubmit={saveGoal}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={goalForm.title}
                onChange={(e) => setGoalForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={2}
                value={goalForm.description}
                onChange={(e) => setGoalForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Stage", "Этап")}</label>
                <WiseSelect
                  value={goalForm.stage}
                  onChange={(val) => setGoalForm((p) => ({ ...p, stage: val }))}
                  options={GOAL_STAGE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <WiseSelect
                  value={goalForm.priority}
                  onChange={(val) => setGoalForm((p) => ({ ...p, priority: val }))}
                  options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Weight (1–100) *", "Вес (1–100) *")}</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={goalForm.weight}
                  onChange={(e) => setGoalForm((p) => ({ ...p, weight: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Date", "Целевая дата")}</label>
                <input
                  type="date"
                  value={goalForm.targetDate}
                  onChange={(e) => setGoalForm((p) => ({ ...p, targetDate: e.target.value }))}
                />
              </div>
            </div>
            {goalModal.editing && goalModal.editing.rawStatus !== "COMPLETED" && (
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={goalForm.status}
                  onChange={(val) => setGoalForm((p) => ({ ...p, status: val }))}
                  options={GOAL_STATUS_OPTIONS.filter((o) => o.value !== "COMPLETED").map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                />
              </div>
            )}
            <div className={styles.formField}>
              <label>{tr("Completion Criteria", "Критерии завершения")}</label>
              <input
                value={goalForm.completionCriteria}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, completionCriteria: e.target.value }))
                }
              />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(goalForm.requireSequential)}
                onChange={(e) =>
                  setGoalForm((p) => ({ ...p, requireSequential: e.target.checked }))
                }
              />
              <span>
                {tr(
                  "Require sequential milestone progression (unlock steps after approval)",
                  "Последовательное прохождение этапов (открывать следующий только после утверждения)",
                )}
              </span>
            </label>
            {!goalModal.editing && (
              <div className={styles.formField}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <label style={{ margin: 0 }}>{tr("Milestone Steps", "Этапы / Шаги к цели")}</label>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() =>
                      setGoalForm((p) => ({
                        ...p,
                        milestonesDraft: [
                          ...(p.milestonesDraft || []),
                          {
                            title: "",
                            description: "",
                            dueAt: "",
                            isCompleted: false,
                            linkUrl: "",
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={12} /> {tr("Add Step", "Добавить шаг")}
                  </button>
                </div>
                {(goalForm.milestonesDraft || []).length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted, #64748b)" }}>
                    {tr(
                      "Optional: break this goal into ordered milestone steps.",
                      "Опционально: разбейте цель на последовательные шаги.",
                    )}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {goalForm.milestonesDraft.map((step, idx) => (
                      <div
                        key={`ms-draft-${idx}`}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          border: "1px solid var(--wise-border, #e2e8f0)",
                          background: "var(--wise-surface-alt, #f8fafc)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <label
                            title={tr("Completed", "Выполнен")}
                            style={{ display: "inline-flex", alignItems: "center", cursor: "pointer" }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(step.isCompleted)}
                              onChange={(e) =>
                                setGoalForm((p) => {
                                  const next = [...(p.milestonesDraft || [])];
                                  next[idx] = { ...next[idx], isCompleted: e.target.checked };
                                  return { ...p, milestonesDraft: next };
                                })
                              }
                            />
                          </label>
                          <input
                            placeholder={tr(`Step ${idx + 1} title *`, `Шаг ${idx + 1}: название *`)}
                            value={step.title}
                            onChange={(e) =>
                              setGoalForm((p) => {
                                const next = [...(p.milestonesDraft || [])];
                                next[idx] = { ...next[idx], title: e.target.value };
                                return { ...p, milestonesDraft: next };
                              })
                            }
                            style={{ flex: 2 }}
                          />
                          <input
                            type="date"
                            value={step.dueAt}
                            onChange={(e) =>
                              setGoalForm((p) => {
                                const next = [...(p.milestonesDraft || [])];
                                next[idx] = { ...next[idx], dueAt: e.target.value };
                                return { ...p, milestonesDraft: next };
                              })
                            }
                            style={{ flex: 1 }}
                          />
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                            onClick={() =>
                              setGoalForm((p) => ({
                                ...p,
                                milestonesDraft: (p.milestonesDraft || []).filter((_, i) => i !== idx),
                              }))
                            }
                            title={tr("Remove step", "Удалить шаг")}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                        <input
                          placeholder={tr("Step description / requirements (optional)", "Описание шага (опционально)")}
                          value={step.description}
                          onChange={(e) =>
                            setGoalForm((p) => {
                              const next = [...(p.milestonesDraft || [])];
                              next[idx] = { ...next[idx], description: e.target.value };
                              return { ...p, milestonesDraft: next };
                            })
                          }
                        />
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <input
                            placeholder={tr("Initial task title (or pick from Task Bank)", "Название задания (или выберите из банка)")}
                            value={step.taskTitle || ""}
                            onChange={(e) =>
                              setGoalForm((p) => {
                                const next = [...(p.milestonesDraft || [])];
                                next[idx] = { ...next[idx], taskTitle: e.target.value };
                                return { ...p, milestonesDraft: next };
                              })
                            }
                            style={{ flex: 1, minWidth: 160 }}
                          />
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() =>
                              setPickingGoalMsBankIdx((cur) => (cur === idx ? null : idx))
                            }
                          >
                            <BookOpen size={12} /> {tr("Task Bank", "Банк заданий")}
                          </button>
                        </div>
                        {step.templateId && (
                          <span style={{ fontSize: 11.5, color: "var(--wise-info-text)" }}>
                            {tr("From Task Bank:", "Из банка заданий:")} {step.templateTitle}
                          </span>
                        )}
                        {pickingGoalMsBankIdx === idx && (
                          <TaskBankPicker
                            open
                            selectedTemplateId={step.templateId || null}
                            onSelect={(tpl) => {
                              setGoalForm((p) => {
                                const next = [...(p.milestonesDraft || [])];
                                next[idx] = {
                                  ...next[idx],
                                  title: next[idx].title || tpl.title,
                                  description: next[idx].description || tpl.description || "",
                                  templateId: tpl.id,
                                  templateTitle: tpl.title,
                                  taskTitle: tpl.title,
                                };
                                return { ...p, milestonesDraft: next };
                              });
                              setPickingGoalMsBankIdx(null);
                            }}
                            onClose={() => setPickingGoalMsBankIdx(null)}
                          />
                        )}
                        <input
                          type="url"
                          placeholder={tr("Optional link (https://docs.google.com/...)", "Ссылка (опционально, https://...)")}
                          value={step.linkUrl || ""}
                          onChange={(e) =>
                            setGoalForm((p) => {
                              const next = [...(p.milestonesDraft || [])];
                              next[idx] = { ...next[idx], linkUrl: e.target.value };
                              return { ...p, milestonesDraft: next };
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setGoalModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Goal", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Review Decision Modal */}
      {reviewModal && (
        <Modal
          title={
            reviewModal.decision === "APPROVED"
              ? tr("Approve Goal Completion", "Подтвердить выполнение цели")
              : tr("Request Goal Revision", "Отправить цель на доработку")
          }
          onClose={() => setReviewModal(null)}
        >
          <form className={styles.formStack} onSubmit={submitReviewDecision}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--wise-text-secondary)" }}>
              <strong>{reviewModal.goal.title}</strong>
            </p>
            <div className={styles.formField}>
              <label>{tr("Review Feedback", "Комментарий проверки")}</label>
              <textarea
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr("Optional review feedback...", "Комментарий для студента...")}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setReviewModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy
                  ? tr("Submitting...", "Отправка...")
                  : reviewModal.decision === "APPROVED"
                    ? tr("Confirm Approval", "Утвердить")
                    : tr("Request Revision", "На доработку")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Add / Edit Milestone Modal (title, checkbox, links, documents) */}
      <MilestoneEditorModal
        open={milestoneEditor}
        studentId={studentId}
        canEditMeta={canManage}
        onSaved={() =>
          notify(
            milestoneEditor?.milestone
              ? tr("Milestone updated.", "Этап обновлён.")
              : tr("Milestone added.", "Этап добавлен."),
          )
        }
        onClose={() => setMilestoneEditor(null)}
        tr={tr}
      />

      {/* Full 6-Section Milestone Detail, Checklist, Submission & Review Modal */}
      <MilestoneDetailModal
        key={milestoneDetail ? `${milestoneDetail.goal?.id}-${milestoneDetail.milestone?.id}` : "closed"}
        open={milestoneDetail}
        mode={mode}
        readOnly={readOnly}
        onMutated={async () => {
          reload();
          if (typeof onProgressChanged === "function") onProgressChanged();
        }}
        onClose={() => setMilestoneDetail(null)}
        tr={tr}
        locale={locale}
      />

      {/* Attach Assignment to Milestone Modal */}
      {attachTaskModal && (
        <Modal
          title={tr("Attach Assignment to Milestone", "Прикрепить задание к этапу")}
          subtitle={`${attachTaskModal.goal.title} · ${attachTaskModal.milestone.title}`}
          onClose={() => {
            setAttachTaskModal(null);
            setShowAttachTaskBank(false);
          }}
          maxWidth={680}
        >
          <form className={styles.formStack} onSubmit={handleAttachTask}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                padding: "8px 10px",
                borderRadius: 10,
                background: taskForm.templateId ? "var(--wise-info-bg)" : "var(--wise-surface-alt)",
                border: "1px solid var(--wise-border)",
                fontSize: 12.5,
              }}
            >
              <span>
                {taskForm.templateId
                  ? `${tr("From Task Bank:", "Из банка заданий:")} ${taskForm.sourceTemplateTitle}`
                  : tr("Create custom task or pick from Task Bank", "Создайте задание вручную или выберите из банка")}
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={showAttachTaskBank ? styles.primaryButton : styles.smallButton}
                  onClick={() => setShowAttachTaskBank((p) => !p)}
                >
                  <BookOpen size={12} />
                  {showAttachTaskBank
                    ? tr("Hide Task Bank", "Скрыть банк")
                    : tr("Choose from Task Bank", "Выбрать из банка заданий")}
                </button>
                {taskForm.templateId && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() =>
                      setTaskForm((p) => ({ ...p, templateId: "", sourceTemplateTitle: "" }))
                    }
                  >
                    <X size={12} /> {tr("Custom", "С нуля")}
                  </button>
                )}
              </div>
            </div>

            {showAttachTaskBank && (
              <TaskBankPicker
                open
                selectedTemplateId={taskForm.templateId || null}
                onSelect={(tpl) => {
                  setTaskForm((p) => ({
                    ...p,
                    templateId: tpl.id,
                    sourceTemplateTitle: tpl.title || "",
                    title: tpl.title || p.title,
                    description: tpl.description || "",
                    instructions: tpl.instructions || "",
                    categoryId: tpl.categoryId || "",
                    priority: tpl.rawPriority || "MEDIUM",
                  }));
                  setShowAttachTaskBank(false);
                }}
                onClose={() => setShowAttachTaskBank(false)}
              />
            )}

            <div className={styles.formField}>
              <label>{tr("Assignment Title *", "Название задания *")}</label>
              <input
                required
                value={taskForm.title}
                onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
                placeholder={tr("e.g., Submit Essay Outline", "Например: Сдать структуру эссе")}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <WiseSelect
                  value={taskForm.priority}
                  onChange={(val) => setTaskForm((p) => ({ ...p, priority: val }))}
                  options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Deadline", "Дедлайн")}</label>
                <input
                  type="date"
                  value={taskForm.deadlineAt}
                  onChange={(e) => setTaskForm((p) => ({ ...p, deadlineAt: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Instructions / Details", "Инструкции")}</label>
              <textarea
                rows={3}
                value={taskForm.description}
                onChange={(e) => setTaskForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setAttachTaskModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Creating...", "Создание...") : tr("Create & Attach Task", "Создать задание")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Student Draft Progress Modal */}
      {studentProgressModal && (
        <Modal
          title={tr("Update Draft Progress", "Обновить черновой прогресс")}
          onClose={() => setStudentProgressModal(null)}
        >
          <form className={styles.formStack} onSubmit={saveStudentProgress}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)" }}>
              {tr(
                "Goal progress increases automatically strictly when your curator or mentor approves milestones.",
                "Прогресс цели увеличивается автоматически только после утверждения этапов куратором или ментором.",
              )}
            </p>
            <div className={styles.formField}>
              <label>{tr("Progress Note", "Заметка о прогрессе")}</label>
              <textarea
                rows={3}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder={tr("Describe what you completed...", "Опишите, что сделано...")}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setStudentProgressModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Draft", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Goal Plan History Modal */}
      {historyModal && (
        <Modal
          title={`${tr("Goal History", "История цели")}: ${historyModal.goal.title}`}
          onClose={() => setHistoryModal(null)}
        >
          {historyModal.loading ? (
            <p>{tr("Loading history...", "Загрузка истории...")}</p>
          ) : historyModal.items.length === 0 ? (
            <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
              {tr("No history entries yet.", "Записей истории пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {historyModal.items.map((h) => (
                <div key={h.id} className={styles.listItem}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>
                        v{h.planVersion} · {h.action}
                      </strong>
                      {h.previousStatus && h.newStatus && h.previousStatus !== h.newStatus && (
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          {h.previousStatus} → {h.newStatus}
                        </span>
                      )}
                      {h.previousWeight !== null &&
                        h.newWeight !== null &&
                        h.previousWeight !== h.newWeight && (
                          <span className={`${styles.badge} ${styles.badgeGray}`}>
                            {tr("Weight", "Вес")}: {h.previousWeight}% → {h.newWeight}%
                          </span>
                        )}
                    </div>
                    {h.feedback && (
                      <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                        {h.feedback}
                      </p>
                    )}
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {[
                        h.changedByName || "",
                        h.createdAt ? new Date(h.createdAt).toLocaleString() : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
