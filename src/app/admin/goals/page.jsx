"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  CheckCircle2,
  Clock3,
  Eye,
  History,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Target,
  Trash2,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import {
  GOAL_STAGE_OPTIONS,
  GOAL_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../../lib/apiMappers";
import { studentsApi } from "../../../lib/services/studentsApi";
import { goalsApi } from "../../../lib/services/goalsApi";

const emptyForm = {
  studentId: "",
  title: "",
  description: "",
  stage: "DISCOVERY",
  priority: "MEDIUM",
  weight: 20,
  targetDate: "",
  status: "IN_PROGRESS",
  completionCriteria: "",
  milestonesText: "",
  notes: "",
};

export default function AdminGoalsPage() {
  const { tr, translateStatus } = useLanguage();

  const [students, setStudents] = useState([]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Filters
  const [studentFilter, setStudentFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [stageFilter, setStageFilter] = useState("All");
  const [search, setSearch] = useState("");

  // Modals
  const [modalMode, setModalMode] = useState(null); // { editing: null | goal }
  const [form, setForm] = useState(emptyForm);
  const [viewGoal, setViewGoal] = useState(null);
  const [historyModal, setHistoryModal] = useState(null); // { goal, items, loading }
  const [reviewModal, setReviewModal] = useState(null); // { goal, decision }
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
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

    async function load() {
      try {
        const stuRes = await studentsApi.list({
          page: 1,
          limit: 100,
          status: "ACTIVE",
        });
        if (!active) return;
        const activeStudents = stuRes.data || [];
        setStudents(activeStudents);

        const goalResults = await Promise.allSettled(
          activeStudents.map(async (stu) => {
            const res = await goalsApi.listByStudent(stu.id);
            return res.goals.map((g) => ({
              ...g,
              studentName: stu.name,
              studentEmail: stu.email,
              weightedProgressPercent: res.weightedProgressPercent,
            }));
          }),
        );
        if (!active) return;

        const merged = [];
        for (const r of goalResults) {
          if (r.status === "fulfilled") merged.push(...r.value);
        }
        setGoals(merged);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load goals.", "Не удалось загрузить цели."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((goal) => {
      if (studentFilter !== "All" && goal.studentId !== studentFilter) return false;
      if (statusFilter !== "All" && goal.rawStatus !== statusFilter) return false;
      if (stageFilter !== "All" && goal.rawStage !== stageFilter) return false;
      if (q) {
        const hay = `${goal.title} ${goal.stage} ${goal.studentName || ""} ${goal.studentEmail || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [goals, studentFilter, statusFilter, stageFilter, search]);

  const completedCount = goals.filter((g) => g.rawStatus === "COMPLETED").length;
  const readyForReviewCount = goals.filter((g) => g.rawStatus === "READY_FOR_REVIEW").length;
  const inProgressCount = goals.filter((g) => g.rawStatus === "IN_PROGRESS").length;

  function openCreate() {
    setModalError("");
    setForm({
      ...emptyForm,
      studentId:
        studentFilter !== "All" ? studentFilter : students[0]?.id || "",
    });
    setModalMode({ editing: null });
  }

  function openEdit(goal) {
    setModalError("");
    setForm({
      studentId: goal.studentId,
      title: goal.title,
      description: goal.description || "",
      stage: goal.rawStage || "DISCOVERY",
      priority: goal.rawPriority || "MEDIUM",
      weight: goal.weight ?? 20,
      targetDate: goal.targetDate || "",
      status:
        goal.rawStatus === "COMPLETED"
          ? "READY_FOR_REVIEW"
          : goal.rawStatus || "IN_PROGRESS",
      completionCriteria: goal.completionCriteria || "",
      milestonesText: "",
      notes: goal.notes || "",
    });
    setModalMode({ editing: goal });
  }

  async function handleSaveGoal(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      if (modalMode?.editing) {
        await goalsApi.update(modalMode.editing.id, {
          title: form.title,
          description: form.description,
          stage: form.stage,
          priority: form.priority,
          weight: Number(form.weight),
          targetDate: form.targetDate,
          status:
            modalMode.editing.rawStatus === "COMPLETED" ? undefined : form.status,
          completionCriteria: form.completionCriteria,
          notes: form.notes,
        });
        setFeedback({ type: "success", text: tr("Goal updated.", "Цель обновлена.") });
      } else {
        if (!form.studentId) {
          setModalError(tr("Please select a student.", "Выберите студента."));
          return;
        }
        const milestones = form.milestonesText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((title, idx) => ({ title, sortOrder: idx }));
        await goalsApi.create(form.studentId, {
          title: form.title,
          description: form.description,
          stage: form.stage,
          priority: form.priority,
          weight: Number(form.weight),
          targetDate: form.targetDate,
          completionCriteria: form.completionCriteria,
          notes: form.notes,
          milestones,
        });
        setFeedback({ type: "success", text: tr("Goal created.", "Цель создана.") });
      }
      setModalMode(null);
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not save goal.", "Ошибка сохранения."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewSubmit(e) {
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
      setFeedback({
        type: "success",
        text:
          reviewModal.decision === "APPROVED"
            ? tr("Goal approved and student progress updated.", "Цель утверждена, прогресс обновлён.")
            : tr("Revision requested.", "Запрошена доработка."),
      });
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMilestone(goal, milestone) {
    try {
      await goalsApi.updateMilestone(goal.id, milestone.id, {
        isCompleted: !milestone.isCompleted,
      });
      const updated = await goalsApi.getById(goal.id);
      setViewGoal({
        ...updated,
        studentName: goal.studentName,
        studentEmail: goal.studentEmail,
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function handleAddMilestone(e) {
    e.preventDefault();
    if (!viewGoal || !newMilestoneTitle.trim()) return;
    try {
      await goalsApi.addMilestone(viewGoal.id, { title: newMilestoneTitle });
      setNewMilestoneTitle("");
      const updated = await goalsApi.getById(viewGoal.id);
      setViewGoal({
        ...updated,
        studentName: viewGoal.studentName,
        studentEmail: viewGoal.studentEmail,
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function handleArchiveMilestone(goal, milestone) {
    try {
      await goalsApi.archiveMilestone(goal.id, milestone.id);
      const updated = await goalsApi.getById(goal.id);
      setViewGoal({
        ...updated,
        studentName: goal.studentName,
        studentEmail: goal.studentEmail,
      });
      reload();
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

  async function handleArchive(goal) {
    try {
      await goalsApi.archive(goal.id);
      setFeedback({
        type: "success",
        text: tr(`Archived goal "${goal.title}".`, `Цель «${goal.title}» архивирована.`),
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("WEIGHTED ROADMAPS & MILESTONES", "ВЗВЕШЕННЫЕ ПЛАНЫ И ВЕХИ")}
          </div>
          <h1>{tr("Goals & Plans", "Цели и планы")}</h1>
          <p>
            {tr(
              "Live PostgreSQL goals, weighted admission roadmaps, milestones, and completion approvals.",
              "Актуальные цели поступления, веса, вехи и подтверждение выполнения из PostgreSQL.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw size={14} />
            {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={openCreate}
            disabled={students.length === 0}
          >
            <Plus size={15} />
            {tr("Create Goal", "Создать цель")}
          </button>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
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

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Target size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Active Goals", "Всего активных целей")}</span>
            <strong>{goals.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Approved / Completed", "Утверждено")}</span>
            <strong>{completedCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Ready for Review", "Ожидают проверки")}</span>
            <strong>{readyForReviewCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <Lock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("In Progress", "В работе")}</span>
            <strong>{inProgressCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            <select
              aria-label={tr("Filter by student", "Фильтр по студенту")}
              className={styles.selectInput}
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
            >
              <option value="All">{tr("All students", "Все студенты")}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label={tr("Filter by status", "Фильтр по статусу")}
              className={styles.selectInput}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">{tr("All statuses", "Все статусы")}</option>
              {GOAL_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {translateStatus(o.label)}
                </option>
              ))}
            </select>

            <select
              aria-label={tr("Filter by stage", "Фильтр по этапу")}
              className={styles.selectInput}
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
            >
              <option value="All">{tr("All stages", "Все этапы")}</option>
              {GOAL_STAGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.controlsRight}>
            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search goals or students...", "Поиск целей или студентов...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error ? (
          <div className={styles.emptyState}>
            <h3>{tr("Could not load goals", "Ошибка загрузки целей")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={reload}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : loading ? (
          <div className={styles.emptyState}>
            <Target size={28} />
            <h3>{tr("Loading goals...", "Загрузка целей...")}</h3>
          </div>
        ) : filteredGoals.length === 0 ? (
          <div className={styles.emptyState}>
            <Target size={28} />
            <h3>{tr("No goals found", "Цели не найдены")}</h3>
            <p>
              {students.length === 0
                ? tr("Create an active student first to assign admission goals.", "Сначала создайте активного студента.")
                : tr("Create a weighted goal or adjust your filters.", "Создайте цель или измените фильтры.")}
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Goal", "Цель")}</th>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Stage & Weight", "Этап и вес")}</th>
                  <th>{tr("Progress", "Прогресс")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredGoals.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <strong>{g.title}</strong>
                      <div style={{ fontSize: 12, color: "#64748b" }}>
                        {tr("Milestones", "Вехи")}:{" "}
                        {g.milestones.filter((m) => m.completed).length}/{g.milestones.length}
                        {g.targetDate ? ` · ${g.targetDate}` : ""}
                      </div>
                    </td>
                    <td>
                      <Link
                        href={`/admin/students/${g.studentId}`}
                        style={{ color: "#1769ea", fontWeight: 600 }}
                      >
                        {g.studentName}
                      </Link>
                    </td>
                    <td>
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>{g.stage}</span>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                        {tr("Weight", "Вес")}: {g.weight} · {g.priority}
                      </div>
                    </td>
                    <td>
                      <div className={styles.progressMiniWrap}>
                        <div className={styles.progressMiniTrack}>
                          <div
                            className={styles.progressMiniFill}
                            style={{ width: `${g.progress}%` }}
                          />
                        </div>
                        <span className={styles.progressMiniLabel}>{g.progress}%</span>
                      </div>
                    </td>
                    <td>
                      <StatusBadge value={g.status} />
                    </td>
                    <td>
                      <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => setViewGoal(g)}
                        >
                          <Eye size={13} />
                          {tr("Milestones", "Вехи")}
                        </button>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => openHistory(g)}
                          title={tr("Goal history", "История цели")}
                        >
                          <History size={14} />
                        </button>
                        {g.rawStatus !== "COMPLETED" && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setModalError("");
                              setReviewFeedback("");
                              setReviewModal({ goal: g, decision: "APPROVED" });
                            }}
                          >
                            <CheckCircle2 size={13} color="#16a34a" />
                            {tr("Approve", "Утвердить")}
                          </button>
                        )}
                        {g.rawStatus === "READY_FOR_REVIEW" && (
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            onClick={() => {
                              setModalError("");
                              setReviewFeedback("");
                              setReviewModal({ goal: g, decision: "REVISION_REQUIRED" });
                            }}
                            title={tr("Request revision", "На доработку")}
                          >
                            <RotateCcw size={14} color="#d97706" />
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => openEdit(g)}
                          title={tr("Edit goal", "Редактировать")}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleArchive(g)}
                          title={tr("Archive goal", "Архивировать")}
                        >
                          <Archive size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalMode && (
        <Modal
          title={
            modalMode.editing
              ? tr("Edit Goal", "Редактировать цель")
              : tr("Create Student Goal", "Создать цель студента")
          }
          onClose={() => setModalMode(null)}
        >
          <form className={styles.formStack} onSubmit={handleSaveGoal}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            {!modalMode.editing && (
              <div className={styles.formField}>
                <label>{tr("Student *", "Студент *")}</label>
                <select
                  required
                  value={form.studentId}
                  onChange={(e) => setForm((p) => ({ ...p, studentId: e.target.value }))}
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.email})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Stage", "Этап")}</label>
                <select
                  value={form.stage}
                  onChange={(e) => setForm((p) => ({ ...p, stage: e.target.value }))}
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
                  value={form.priority}
                  onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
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
                  value={form.weight}
                  onChange={(e) => setForm((p) => ({ ...p, weight: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Date", "Целевая дата")}</label>
                <input
                  type="date"
                  value={form.targetDate}
                  onChange={(e) => setForm((p) => ({ ...p, targetDate: e.target.value }))}
                />
              </div>
            </div>
            {modalMode.editing && modalMode.editing.rawStatus !== "COMPLETED" && (
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                >
                  {GOAL_STATUS_OPTIONS.filter((o) => o.value !== "COMPLETED").map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {!modalMode.editing && (
              <div className={styles.formField}>
                <label>{tr("Milestones (one per line)", "Вехи (по одной на строку)")}</label>
                <textarea
                  rows={3}
                  value={form.milestonesText}
                  onChange={(e) => setForm((p) => ({ ...p, milestonesText: e.target.value }))}
                />
              </div>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setModalMode(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Goal", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {viewGoal && (
        <Modal
          title={`${viewGoal.title} — ${viewGoal.studentName || ""}`}
          onClose={() => setViewGoal(null)}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <StatusBadge value={viewGoal.status} />
              <span className={`${styles.badge} ${styles.badgeBlue}`}>{viewGoal.stage}</span>
              <span className={`${styles.badge} ${styles.badgeGray}`}>
                {tr("Weight", "Вес")}: {viewGoal.weight}
              </span>
            </div>
            {viewGoal.description && (
              <p style={{ margin: 0, fontSize: 13.5, color: "#475569" }}>{viewGoal.description}</p>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <strong style={{ fontSize: 13 }}>{tr("Milestones", "Вехи")}</strong>
              {viewGoal.milestones.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "#94a3b8" }}>
                  {tr("No milestones yet.", "Вех пока нет.")}
                </p>
              ) : (
                viewGoal.milestones.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: 13.5,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={m.completed}
                        onChange={() => handleToggleMilestone(viewGoal, m)}
                      />
                      <span style={{ textDecoration: m.completed ? "line-through" : "none" }}>
                        {m.title}
                      </span>
                    </label>
                    <button
                      type="button"
                      className={styles.iconActionBtn}
                      onClick={() => handleArchiveMilestone(viewGoal, m)}
                      title={tr("Remove milestone", "Удалить веху")}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddMilestone} style={{ display: "flex", gap: 8 }}>
              <input
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                placeholder={tr("Add a new milestone...", "Новая веха...")}
                style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #dbe3ef" }}
              />
              <button type="submit" className={styles.primaryButton}>
                <Plus size={14} />
                {tr("Add", "Добавить")}
              </button>
            </form>
          </div>
        </Modal>
      )}

      {reviewModal && (
        <Modal
          title={
            reviewModal.decision === "APPROVED"
              ? tr("Approve Goal Completion", "Подтвердить выполнение цели")
              : tr("Request Revision", "Отправить на доработку")
          }
          onClose={() => setReviewModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleReviewSubmit}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <p style={{ margin: 0, fontSize: 13.5 }}>
              <strong>{reviewModal.goal.title}</strong>
            </p>
            <div className={styles.formField}>
              <label>{tr("Feedback", "Комментарий")}</label>
              <textarea
                rows={3}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setReviewModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Submitting...", "Отправка...") : tr("Confirm", "Подтвердить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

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
