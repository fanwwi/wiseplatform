"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  History,
  Lock,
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
import { useLanguage } from "../../i18n/LanguageContext";
import {
  GOAL_STAGE_OPTIONS,
  GOAL_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../lib/apiMappers";
import { goalsApi } from "../../lib/services/goalsApi";

const emptyGoalForm = {
  title: "",
  description: "",
  category: "",
  stage: "DISCOVERY",
  priority: "MEDIUM",
  weight: 20,
  targetDate: "",
  status: "NOT_STARTED",
  completionCriteria: "",
  notes: "",
  milestonesText: "",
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
  onProgressChanged,
}) {
  const { tr } = useLanguage();
  const isReadOnly = readOnly || mode === "secondary-curator";
  const canManage =
    !isReadOnly && (mode === "admin" || mode === "primary-curator");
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

  // Milestone add modal
  const [milestoneModal, setMilestoneModal] = useState(null); // goal
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDue, setMilestoneDue] = useState("");

  // Student progress modal
  const [studentProgressModal, setStudentProgressModal] = useState(null);
  const [draftPercent, setDraftPercent] = useState("50");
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
  }, [studentId, reloadTick, tr]);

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
      completionCriteria: goal.completionCriteria || "",
      notes: goal.notes || "",
      milestonesText: "",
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
          completionCriteria: goalForm.completionCriteria,
          notes: goalForm.notes,
        });
        setGoalModal(null);
        notify(tr("Goal updated.", "Цель обновлена."));
      } else {
        const milestones = goalForm.milestonesText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((title, idx) => ({ title, sortOrder: idx }));

        await goalsApi.create(studentId, {
          title: goalForm.title,
          description: goalForm.description,
          category: goalForm.category,
          stage: goalForm.stage,
          priority: goalForm.priority,
          weight: Number(goalForm.weight),
          targetDate: goalForm.targetDate,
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
    if (!reviewModal) return;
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
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMilestone(goal, milestone) {
    if (!canManage) return;
    try {
      await goalsApi.updateMilestone(goal.id, milestone.id, {
        isCompleted: !milestone.isCompleted,
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function handleAddMilestone(e) {
    e.preventDefault();
    if (!milestoneModal || !milestoneTitle.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await goalsApi.addMilestone(milestoneModal.id, {
        title: milestoneTitle,
        dueAt: milestoneDue || undefined,
      });
      setMilestoneModal(null);
      setMilestoneTitle("");
      setMilestoneDue("");
      notify(tr("Milestone added.", "Веха добавлена."));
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
    setDraftPercent(String(goal.progress ?? 0));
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
        progressPercent: Number(draftPercent),
        studentProgressNote: draftNote,
      });
      setStudentProgressModal(null);
      notify(tr("Draft progress saved.", "Черновой прогресс сохранён."));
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
          `Submitted "${goal.title}" for curator review.`,
          `Цель «${goal.title}» отправлена куратору на проверку.`,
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
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            color: "#475569",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Lock size={14} />
          {tr(
            "Secondary Curator view: goals and milestones are read-only.",
            "Режим второго куратора: цели и вехи доступны только для чтения.",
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
            background: feedback.type === "error" ? "#fef2f2" : "#ecfdf5",
            color: feedback.type === "error" ? "#991b1b" : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : "1px solid #a7f3d0",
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
            <h2>{tr("Weighted Goals & Milestones", "Взвешенные цели и вехи")}</h2>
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
                : tr("Your curator will configure your admission goals and milestones.", "Ваш куратор настроит цели и план поступления.")}
            </p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {goals.map((goal) => (
              <div
                key={goal.id}
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: "1px solid #e6edf6",
                  background: "#fbfdff",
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
                      <strong style={{ fontSize: 15, color: "#142c4c" }}>{goal.title}</strong>
                      <StatusBadge value={goal.status} />
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>{goal.stage}</span>
                      <span className={`${styles.badge} ${styles.badgeGray}`}>
                        {tr("Weight", "Вес")}: {goal.weight}
                      </span>
                      <span style={{ fontSize: 11.5, color: "#94a3b8" }}>v{goal.planVersion}</span>
                    </div>
                    {goal.description && (
                      <p style={{ margin: "6px 0 0", fontSize: 13, color: "#475569" }}>
                        {goal.description}
                      </p>
                    )}
                    <div style={{ marginTop: 6, fontSize: 12, color: "#64748b", display: "flex", gap: 14, flexWrap: "wrap" }}>
                      <span>{tr("Priority", "Приоритет")}: {goal.priority}</span>
                      {goal.targetDate && <span>{tr("Target", "Срок")}: {goal.targetDate}</span>}
                      <span>{tr("Draft progress", "Черновой прогресс")}: {goal.progress}%</span>
                      {goal.confirmedByName && (
                        <span style={{ color: "#15803d", fontWeight: 600 }}>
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

                    {canManage && (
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
                            <CheckCircle2 size={13} color="#16a34a" />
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
                            <RotateCcw size={13} color="#d97706" />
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
                    )}
                  </div>
                </div>

                {goal.studentProgressNote && (
                  <div style={{ fontSize: 12.5, padding: "8px 11px", borderRadius: 8, background: "#f1f5f9", color: "#334155" }}>
                    <strong>{tr("Student note:", "Комментарий студента:")}</strong> {goal.studentProgressNote}
                  </div>
                )}

                {goal.curatorFeedback && (
                  <div style={{ fontSize: 12.5, padding: "8px 11px", borderRadius: 8, background: "#eff6ff", color: "#1e40af" }}>
                    <strong>{tr("Curator feedback:", "Отзыв куратора:")}</strong> {goal.curatorFeedback}
                  </div>
                )}

                {/* Milestones */}
                <div style={{ borderTop: "1px solid #e9eef5", paddingTop: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                      {tr("Milestones", "Вехи")} ({goal.milestones.filter((m) => m.completed).length}/{goal.milestones.length})
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => {
                          setModalError("");
                          setMilestoneTitle("");
                          setMilestoneDue("");
                          setMilestoneModal(goal);
                        }}
                      >
                        <Plus size={12} />
                        {tr("Add milestone", "Добавить веху")}
                      </button>
                    )}
                  </div>

                  {goal.milestones.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12.5, color: "#94a3b8" }}>
                      {tr("No milestones yet.", "Вех пока нет.")}
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {goal.milestones.map((m) => (
                        <div
                          key={m.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 13,
                          }}
                        >
                          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: canManage ? "pointer" : "default" }}>
                            <input
                              type="checkbox"
                              checked={m.completed}
                              disabled={!canManage}
                              onChange={() => handleToggleMilestone(goal, m)}
                            />
                            <span style={{ textDecoration: m.completed ? "line-through" : "none", color: m.completed ? "#94a3b8" : "#1e293b" }}>
                              {m.title}
                            </span>
                            {m.dueDate && (
                              <span style={{ fontSize: 11.5, color: "#94a3b8" }}>({m.dueDate})</span>
                            )}
                          </label>
                          {canManage && (
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              onClick={() => handleArchiveMilestone(goal, m)}
                              title={tr("Remove milestone", "Удалить веху")}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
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
                <select
                  value={goalForm.stage}
                  onChange={(e) => setGoalForm((p) => ({ ...p, stage: e.target.value }))}
                >
                  {GOAL_STAGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <select
                  value={goalForm.priority}
                  onChange={(e) => setGoalForm((p) => ({ ...p, priority: e.target.value }))}
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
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
                <select
                  value={goalForm.status}
                  onChange={(e) => setGoalForm((p) => ({ ...p, status: e.target.value }))}
                >
                  {GOAL_STATUS_OPTIONS.filter((o) => o.value !== "COMPLETED").map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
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
            {!goalModal.editing && (
              <div className={styles.formField}>
                <label>{tr("Initial Milestones (one per line)", "Начальные вехи (по одной на строку)")}</label>
                <textarea
                  rows={3}
                  value={goalForm.milestonesText}
                  onChange={(e) =>
                    setGoalForm((p) => ({ ...p, milestonesText: e.target.value }))
                  }
                  placeholder={tr("Outline draft\nCurator feedback\nFinal polish", "Черновик\nПравки куратора\nФинал")}
                />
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <p style={{ margin: 0, fontSize: 13.5, color: "#475569" }}>
              <strong>{reviewModal.goal.title}</strong>
            </p>
            <div className={styles.formField}>
              <label>{tr("Curator / Admin Feedback", "Комментарий проверки")}</label>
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

      {/* Add Milestone Modal */}
      {milestoneModal && (
        <Modal
          title={tr("Add Milestone", "Добавить веху")}
          onClose={() => setMilestoneModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleAddMilestone}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Milestone Title *", "Название вехи *")}</label>
              <input
                required
                value={milestoneTitle}
                onChange={(e) => setMilestoneTitle(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Due Date", "Срок")}</label>
              <input
                type="date"
                value={milestoneDue}
                onChange={(e) => setMilestoneDue(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setMilestoneModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Adding...", "Добавление...") : tr("Add Milestone", "Добавить")}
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
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Draft Progress (%)", "Черновой прогресс (%)")}: {draftPercent}%</label>
              <input
                type="range"
                min={0}
                max={100}
                value={draftPercent}
                onChange={(e) => setDraftPercent(e.target.value)}
              />
            </div>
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
            <p style={{ color: "#64748b", fontSize: 13.5 }}>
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
                      <p style={{ margin: "4px 0 0", fontSize: 13, color: "#475569" }}>
                        {h.feedback}
                      </p>
                    )}
                    <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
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
