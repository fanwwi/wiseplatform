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

import styles from "../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import {
  GOAL_STAGE_OPTIONS,
  GOAL_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../../lib/apiMappers";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { goalsApi } from "../../../lib/services/goalsApi";

const emptyForm = {
  studentId: "",
  title: "",
  description: "",
  stage: "ESSAYS_DOCS",
  priority: "HIGH",
  weight: 20,
  targetDate: "",
  status: "IN_PROGRESS",
  completionCriteria: "",
};

/**
 * Curator Goals & Milestones page (/curator/goals).
 * Loads ONLY this curator's actively assigned students via GET /curators/me/students
 * and strictly enforces PRIMARY (read/write) vs SECONDARY (read-only) permissions.
 */
export default function CuratorGoalsPage() {
  const { tr, translateStatus } = useLanguage();

  const [assignedRows, setAssignedRows] = useState([]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");

  const [modalMode, setModalMode] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [reviewModal, setReviewModal] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [viewGoal, setViewGoal] = useState(null);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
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
    let active = true;

    async function load() {
      try {
        const res = await curatorsApi.getMyStudents({ page: 1, limit: 100 });
        if (!active) return;
        const rows = (res.data || []).filter((r) => r.student);
        setAssignedRows(rows);

        const goalResults = await Promise.allSettled(
          rows.map(async (row) => {
            const stu = row.student;
            const gRes = await goalsApi.listByStudent(stu.id);
            return gRes.goals.map((g) => ({
              ...g,
              studentName: stu.name,
              studentEmail: stu.email,
              assignmentRole: row.assignmentRole,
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
            : tr("Failed to load curator goals.", "Не удалось загрузить цели."),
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

  const primaryStudents = useMemo(
    () =>
      assignedRows
        .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
        .map((r) => r.student),
    [assignedRows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((g) => {
      if (statusFilter !== "All" && g.rawStatus !== statusFilter) return false;
      if (q) {
        const hay = `${g.title} ${g.studentName || ""} ${g.stage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [goals, statusFilter, search]);

  function openCreate() {
    if (primaryStudents.length === 0) return;
    setModalError("");
    setForm({
      ...emptyForm,
      studentId: primaryStudents[0].id,
    });
    setModalMode({ editing: null });
  }

  function openEdit(g) {
    if (g.assignmentRole !== "PRIMARY") return;
    setModalError("");
    setForm({
      studentId: g.studentId,
      title: g.title,
      description: g.description || "",
      stage: g.rawStage || "ESSAYS_DOCS",
      priority: g.rawPriority || "MEDIUM",
      weight: g.weight ?? 20,
      targetDate: g.targetDate || "",
      status:
        g.rawStatus === "COMPLETED"
          ? "READY_FOR_REVIEW"
          : g.rawStatus || "IN_PROGRESS",
      completionCriteria: g.completionCriteria || "",
    });
    setModalMode({ editing: g });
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
        });
        setFeedback({ type: "success", text: tr("Goal updated.", "Цель обновлена.") });
      } else {
        await goalsApi.create(form.studentId, {
          title: form.title,
          description: form.description,
          stage: form.stage,
          priority: form.priority,
          weight: Number(form.weight),
          targetDate: form.targetDate,
          completionCriteria: form.completionCriteria,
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

  async function handleReview(e) {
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
            ? tr("Goal approved.", "Цель утверждена.")
            : tr("Revision requested.", "Отправлено на доработку."),
      });
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMilestone(goal, milestone) {
    if (goal.assignmentRole !== "PRIMARY") return;
    try {
      await goalsApi.updateMilestone(goal.id, milestone.id, {
        isCompleted: !milestone.isCompleted,
      });
      const updated = await goalsApi.getById(goal.id);
      setViewGoal({
        ...updated,
        studentName: goal.studentName,
        assignmentRole: goal.assignmentRole,
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function handleAddMilestone(e) {
    e.preventDefault();
    if (!viewGoal || viewGoal.assignmentRole !== "PRIMARY" || !newMilestoneTitle.trim()) {
      return;
    }
    try {
      await goalsApi.addMilestone(viewGoal.id, { title: newMilestoneTitle });
      setNewMilestoneTitle("");
      const updated = await goalsApi.getById(viewGoal.id);
      setViewGoal({
        ...updated,
        studentName: viewGoal.studentName,
        assignmentRole: viewGoal.assignmentRole,
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function handleArchiveMilestone(goal, milestone) {
    if (goal.assignmentRole !== "PRIMARY") return;
    try {
      await goalsApi.archiveMilestone(goal.id, milestone.id);
      const updated = await goalsApi.getById(goal.id);
      setViewGoal({
        ...updated,
        studentName: goal.studentName,
        assignmentRole: goal.assignmentRole,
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
    if (goal.assignmentRole !== "PRIMARY") return;
    try {
      await goalsApi.archive(goal.id);
      setFeedback({ type: "success", text: tr("Goal archived.", "Цель архивирована.") });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  const completedCount = goals.filter((g) => g.rawStatus === "COMPLETED").length;
  const readyCount = goals.filter((g) => g.rawStatus === "READY_FOR_REVIEW").length;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("INDIVIDUAL ADMISSION PLANS", "ИНДИВИДУАЛЬНЫЕ ПЛАНЫ ПОСТУПЛЕНИЯ")}
          </div>
          <h1>{tr("Goals & Plans", "Цели и планы")}</h1>
          <p>
            {tr(
              "Manage weighted goals for your Primary students; Secondary assignments are read-only.",
              "Управляйте целями ваших основных студентов; доп. назначения доступны только для чтения.",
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
          {primaryStudents.length > 0 && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={openCreate}
            >
              <Plus size={15} />
              {tr("Create Goal", "Создать цель")}
            </button>
          )}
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

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Target size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Student Goals", "Цели моих студентов")}</span>
            <strong>{goals.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Approved", "Утверждено")}</span>
            <strong>{completedCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Awaiting Review", "Ожидают проверки")}</span>
            <strong>{readyCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            <select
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
            <h3>{tr("Could not load goals", "Ошибка загрузки")}</h3>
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
        ) : filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Target size={28} />
            <h3>{tr("No goals found", "Цели не найдены")}</h3>
            <p>
              {tr(
                "No goals match your current filters for assigned students.",
                "У назначенных вам студентов пока нет целей по выбранным фильтрам.",
              )}
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Goal", "Цель")}</th>
                  <th>{tr("Student & Role", "Студент и роль")}</th>
                  <th>{tr("Stage & Weight", "Этап и вес")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((g) => {
                  const isPrimary = g.assignmentRole === "PRIMARY";
                  return (
                    <tr key={g.id}>
                      <td>
                        <strong>{g.title}</strong>
                        <div style={{ fontSize: 12, color: "#64748b" }}>
                          {tr("Draft progress", "Прогресс")}: {g.progress}%
                          {g.targetDate ? ` · ${g.targetDate}` : ""}
                        </div>
                      </td>
                      <td>
                        <Link
                          href={`/curator/students/${g.studentId}`}
                          style={{ color: "#1769ea", fontWeight: 600 }}
                        >
                          {g.studentName}
                        </Link>
                        <div style={{ marginTop: 4 }}>
                          <span
                            className={`${styles.badge} ${
                              isPrimary ? styles.badgeBlue : styles.badgeGray
                            }`}
                          >
                            {isPrimary
                              ? "PRIMARY"
                              : tr("SECONDARY · Read-only", "SECONDARY · Только чтение")}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span>{g.stage}</span>
                        <div style={{ fontSize: 12, color: "#64748b" }}>
                          {tr("Weight", "Вес")}: {g.weight}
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
                            onClick={() => {
                              setNewMilestoneTitle("");
                              setViewGoal(g);
                            }}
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
                          {isPrimary ? (
                            <>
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
                            </>
                          ) : (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                fontSize: 12,
                                color: "#64748b",
                              }}
                            >
                              <Lock size={12} />
                              {tr("Read-only", "Только чтение")}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
              : tr("Create Goal for Primary Student", "Создать цель для основного студента")
          }
          onClose={() => setModalMode(null)}
        >
          <form className={styles.formStack} onSubmit={handleSaveGoal}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            {!modalMode.editing && (
              <div className={styles.formField}>
                <label>{tr("Primary Student *", "Основной студент *")}</label>
                <select
                  required
                  value={form.studentId}
                  onChange={(e) => setForm((p) => ({ ...p, studentId: e.target.value }))}
                >
                  {primaryStudents.map((s) => (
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

      {reviewModal && (
        <Modal
          title={
            reviewModal.decision === "APPROVED"
              ? tr("Approve Goal Completion", "Подтвердить выполнение")
              : tr("Request Revision", "Отправить на доработку")
          }
          onClose={() => setReviewModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleReview}>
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
              {viewGoal.assignmentRole !== "PRIMARY" && (
                <span className={`${styles.badge} ${styles.badgeGray}`}>
                  <Lock size={11} /> {tr("Read-only", "Только чтение")}
                </span>
              )}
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
                        cursor: viewGoal.assignmentRole === "PRIMARY" ? "pointer" : "default",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={m.completed}
                        disabled={viewGoal.assignmentRole !== "PRIMARY"}
                        onChange={() => handleToggleMilestone(viewGoal, m)}
                      />
                      <span style={{ textDecoration: m.completed ? "line-through" : "none" }}>
                        {m.title}
                      </span>
                    </label>
                    {viewGoal.assignmentRole === "PRIMARY" && (
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() => handleArchiveMilestone(viewGoal, m)}
                        title={tr("Remove milestone", "Удалить веху")}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
            {viewGoal.assignmentRole === "PRIMARY" && (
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
            )}
          </div>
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
