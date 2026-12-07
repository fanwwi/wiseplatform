"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  Lock,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../lib/apiMappers";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import { goalsApi } from "../../lib/services/goalsApi";

function defaultDatePlusDays(days = 7) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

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
  const { tr, translateStatus } = useLanguage();
  const isReadOnly = readOnly || mode === "secondary-curator";
  const canManage =
    !isReadOnly && (mode === "admin" || mode === "primary-curator");

  const [assignments, setAssignments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    templateId: "",
    title: "",
    description: "",
    personalInstruction: "",
    categoryId: "",
    goalId: "",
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
        const [items, cats, tplRes, goalsRes] = await Promise.all([
          assignmentsApi.listByStudent(studentId, { signal: controller.signal }),
          assignmentsApi.listCategories({}, { signal: controller.signal }),
          canManage
            ? assignmentsApi.listTemplates(
                { page: 1, limit: 100 },
                { signal: controller.signal },
              )
            : Promise.resolve({ data: [] }),
          goalsApi.listByStudent(studentId, {}, { signal: controller.signal }),
        ]);
        if (!active || controller.signal.aborted) return;
        setAssignments(items);
        setCategories(cats);
        setTemplates(tplRes.data || []);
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
    setCreateForm({
      templateId: "",
      title: "",
      description: "",
      personalInstruction: "",
      categoryId: categories[0]?.id || "",
      goalId: "",
      priority: "MEDIUM",
      deadlineAt: defaultDatePlusDays(7),
      allowResubmission: true,
    });
    setShowCreateModal(true);
  }

  function handleSelectTemplate(templateId) {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) {
      setCreateForm((p) => ({ ...p, templateId: "" }));
      return;
    }
    setCreateForm((p) => ({
      ...p,
      templateId: tpl.id,
      title: tpl.title,
      description: tpl.description || "",
      categoryId: tpl.categoryId || p.categoryId,
      priority: tpl.rawPriority || "MEDIUM",
      deadlineAt: defaultDatePlusDays(tpl.defaultDays || 7),
    }));
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!createForm.title.trim() || !createForm.deadlineAt) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createForStudent(studentId, createForm);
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
    if (!reviewTarget || !canManage) return;
    setBusy(true);
    setModalError("");
    try {
      const res = await assignmentsApi.createReview(reviewTarget.id, {
        decision,
        feedback: reviewFeedback,
        submissionId: reviewTarget.latestSubmission?.id,
      });
      if (res.assignment) setReviewTarget(res.assignment);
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
            background: "#f5f3ff",
            border: "1px solid #ddd6fe",
            color: "#5b21b6",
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
                    <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#475569" }}>
                      {item.personalInstruction || item.description}
                    </p>
                  )}
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                    {[
                      item.category,
                      `${tr("Due", "Срок")}: ${item.deadline || "—"}`,
                      `${item.submissions.length} ${tr("attempt(s)", "попыт.")}`,
                      item.reviews.length > 0
                        ? `${item.reviews.length} ${tr("review(s)", "провер.")}`
                        : "",
                      item.goalTitle ? `${tr("Goal", "Цель")}: ${item.goalTitle}` : "",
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
          maxWidth={600}
        >
          <form className={styles.formStack} onSubmit={handleCreateSubmit}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}

            {templates.length > 0 && (
              <div className={styles.formField}>
                <label>{tr("Load from Template (optional)", "Из шаблона (необязательно)")}</label>
                <select
                  value={createForm.templateId}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                >
                  <option value="">{tr("— Custom assignment —", "— Произвольное задание —")}</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.category}, {t.defaultDays}d)
                    </option>
                  ))}
                </select>
              </div>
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
                <select
                  value={createForm.categoryId}
                  onChange={(e) => setCreateForm((p) => ({ ...p, categoryId: e.target.value }))}
                >
                  <option value="">{tr("General", "Общая")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <select
                  value={createForm.priority}
                  onChange={(e) => setCreateForm((p) => ({ ...p, priority: e.target.value }))}
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {translateStatus(o.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Due Date *", "Дедлайн *")}</label>
                <input
                  type="date"
                  required
                  value={createForm.deadlineAt}
                  onChange={(e) => setCreateForm((p) => ({ ...p, deadlineAt: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Link to Goal", "Связать с целью")}</label>
                <select
                  value={createForm.goalId}
                  onChange={(e) => setCreateForm((p) => ({ ...p, goalId: e.target.value }))}
                >
                  <option value="">{tr("No linked goal", "Без привязки к цели")}</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({g.stage})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={3}
                value={createForm.description}
                onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
              />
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
          maxWidth={560}
        >
          <form className={styles.formStack} onSubmit={handleEditSubmit}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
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
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
                >
                  {ASSIGNMENT_STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {translateStatus(o.label)}
                    </option>
                  ))}
                </select>
              </div>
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
        <Modal
          title={reviewTarget.title}
          subtitle={`${tr("Due", "Срок")}: ${reviewTarget.deadline || "—"} · ${translateStatus(reviewTarget.status)}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={680}
        >
          <div className={styles.formStack}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            {reviewLoading && (
              <p style={{ margin: 0, fontSize: 12.5, color: "#64748b" }}>
                {tr("Refreshing latest submissions...", "Загрузка последних попыток...")}
              </p>
            )}

            <div>
              <strong style={{ fontSize: 13 }}>
                {tr("Submission Attempts", "Попытки сдачи")} ({reviewTarget.submissions.length})
              </strong>
              {reviewTarget.submissions.length === 0 ? (
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "#64748b" }}>
                  {tr("Student has not submitted work yet.", "Студент ещё не отправил работу.")}
                </p>
              ) : (
                <div className={styles.listStack} style={{ marginTop: 8, maxHeight: 230, overflowY: "auto" }}>
                  {reviewTarget.submissions.map((sub) => (
                    <div key={sub.id} className={styles.listItem}>
                      <div style={{ width: "100%" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <strong>
                            {tr("Attempt", "Попытка")} #{sub.attemptNumber}
                          </strong>
                          <span style={{ fontSize: 12, color: sub.isLate ? "#dc2626" : "#64748b" }}>
                            {sub.submittedAt ? new Date(sub.submittedAt).toLocaleString() : ""}
                            {sub.isLate ? ` · ${tr(`${sub.daysLate}d late`, `опоздание ${sub.daysLate}д`)}` : ""}
                          </span>
                        </div>
                        {sub.textContent && (
                          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#334155", whiteSpace: "pre-wrap" }}>
                            {sub.textContent}
                          </p>
                        )}
                        {sub.structuredResponse && (
                          <div style={{ marginTop: 6, padding: "8px 10px", borderRadius: 8, background: "#f1f5f9", fontSize: 12 }}>
                            {Object.entries(sub.structuredResponse).map(([k, v]) => (
                              <div key={k}>
                                <strong>{k}:</strong> {typeof v === "object" ? JSON.stringify(v) : String(v)}
                              </div>
                            ))}
                          </div>
                        )}
                        {sub.externalLink && (
                          <a
                            href={sub.externalLink}
                            target="_blank"
                            rel="noreferrer"
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5, color: "#1769ea", marginTop: 6 }}
                          >
                            <ExternalLink size={12} /> {sub.externalLink}
                          </a>
                        )}
                        {sub.attachments.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {sub.attachments.map((att) => (
                              <span key={att.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                                <Paperclip size={11} /> {att.fileName} ({att.size})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {reviewTarget.reviews.length > 0 && (
              <div>
                <strong style={{ fontSize: 13 }}>
                  {tr("Review History", "История проверок")} ({reviewTarget.reviews.length})
                </strong>
                <div className={styles.listStack} style={{ marginTop: 8 }}>
                  {reviewTarget.reviews.map((rev) => (
                    <div key={rev.id} className={styles.listItem}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong>{rev.reviewerName}</strong>
                          <StatusBadge value={rev.decision} />
                          <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                            {rev.reviewedAt ? new Date(rev.reviewedAt).toLocaleString() : ""}
                          </span>
                        </div>
                        {rev.feedback && (
                          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#475569" }}>
                            {rev.feedback}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canManage && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Review Feedback", "Комментарий проверки")}</label>
                  <textarea
                    rows={3}
                    value={reviewFeedback}
                    onChange={(e) => setReviewFeedback(e.target.value)}
                    placeholder={tr(
                      "Provide detailed feedback or revision instructions...",
                      "Укажите подробный отзыв или правки...",
                    )}
                  />
                </div>
                <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={busy}
                    onClick={() => handleSubmitReview("UNDER_REVIEW")}
                  >
                    {tr("Mark Under Review", "На проверке")}
                  </button>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    style={{ background: "#dc5252" }}
                    disabled={busy}
                    onClick={() => handleSubmitReview("REVISION_REQUIRED")}
                  >
                    <RotateCcw size={14} /> {tr("Request Revision", "На доработку")}
                  </button>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    style={{ background: "#199565" }}
                    disabled={busy}
                    onClick={() => handleSubmitReview("APPROVED")}
                  >
                    <CheckCircle2 size={14} /> {tr("Approve", "Одобрить")}
                  </button>
                </div>
              </>
            )}

            {/* Discussion Comments */}
            <div style={{ borderTop: "1px solid #e7edf6", paddingTop: 12 }}>
              <strong style={{ fontSize: 13 }}>
                {tr("Comments", "Комментарии")} ({reviewTarget.comments.length})
              </strong>
              {reviewTarget.comments.length > 0 && (
                <div className={styles.listStack} style={{ marginTop: 8 }}>
                  {reviewTarget.comments.map((c) => (
                    <div key={c.id} className={styles.listItem}>
                      <div>
                        <strong style={{ fontSize: 12.5 }}>{c.authorName}</strong>{" "}
                        <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                          {c.createdAt ? new Date(c.createdAt).toLocaleString() : ""}
                        </span>
                        <p style={{ margin: "3px 0 0", fontSize: 13, color: "#334155" }}>{c.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {canManage && (
                <form onSubmit={handleAddComment} style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <input
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder={tr("Add a comment...", "Добавить комментарий...")}
                    style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #dbe3ef" }}
                  />
                  <button type="submit" className={styles.secondaryButton} disabled={busy || !commentBody.trim()}>
                    <Send size={13} /> {tr("Post", "Отправить")}
                  </button>
                </form>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* History Modal */}
      {historyModal && (
        <Modal
          title={`${tr("Assignment History", "История задания")}: ${historyModal.item.title}`}
          onClose={() => setHistoryModal(null)}
        >
          {historyModal.loading ? (
            <p>{tr("Loading history...", "Загрузка истории...")}</p>
          ) : !historyModal.data ||
            (historyModal.data.activityLogs.length === 0 &&
              historyModal.data.deadlineHistory.length === 0) ? (
            <p style={{ color: "#64748b", fontSize: 13.5 }}>
              {tr("No audit events yet.", "Записей аудита пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {historyModal.data.deadlineHistory.map((d) => (
                <div key={`dl-${d.id}`} className={styles.listItem}>
                  <div>
                    <strong>
                      {tr("Deadline changed", "Перенос срока")}: {d.previousDueAt} → {d.newDueAt}
                    </strong>
                    {d.reason && <p style={{ margin: "3px 0 0", fontSize: 13 }}>{d.reason}</p>}
                    <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                      {d.changedByName} · {d.changedAt ? new Date(d.changedAt).toLocaleString() : ""}
                    </span>
                  </div>
                </div>
              ))}
              {historyModal.data.activityLogs.map((l) => (
                <div key={`log-${l.id}`} className={styles.listItem}>
                  <div>
                    <strong>{l.actionType}</strong>
                    <p style={{ margin: "3px 0 0", fontSize: 13, color: "#475569" }}>{l.description}</p>
                    <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                      {l.actorName || ""} · {l.createdAt ? new Date(l.createdAt).toLocaleString() : ""}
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
