"use client";

import { BookOpen, Eye, Lock, Pencil, Plus, Trash2 } from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import TaskBankPicker from "../assignments/TaskBankPicker";
import {
  GOAL_STAGE_OPTIONS,
  GOAL_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../lib/apiMappers";
import { formatDateTime } from "../../lib/formatters";
import MilestoneAttachmentsBar from "./MilestoneAttachmentsBar";
import styles from "./GoalsWorkspace.module.css";

export function GoalFormModal({
  mode,
  modalMode,
  form,
  setForm,
  students,
  modalError,
  busy,
  onSubmit,
  onClose,
  tr,
}) {
  const isEditing = Boolean(modalMode?.editing);
  const createTitle =
    mode === "curator"
      ? tr("Create Goal for Primary Student", "Создать цель для основного студента")
      : tr("Create Student Goal", "Создать цель студента");

  return (
    <Modal
      title={isEditing ? tr("Edit Goal", "Редактировать цель") : createTitle}
      onClose={onClose}
    >
      <form className={adminStyles.formStack} onSubmit={onSubmit}>
        {modalError && <div className={styles.modalError}>{modalError}</div>}
        {!isEditing && (
          <div className={adminStyles.formField}>
            <label>{tr("Student *", "Студент *")}</label>
            <WiseSelect
              value={form.studentId}
              onChange={(val) => setForm((p) => ({ ...p, studentId: val }))}
              options={students.map((s) => ({
                value: s.id,
                label: s.name,
                sublabel: s.email,
              }))}
            />
          </div>
        )}
        <div className={adminStyles.formField}>
          <label>{tr("Title *", "Название *")}</label>
          <input
            required
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
          />
        </div>
        <div className={adminStyles.formField}>
          <label>{tr("Description", "Описание")}</label>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          />
        </div>
        <div className={adminStyles.formGrid}>
          <div className={adminStyles.formField}>
            <label>{tr("Stage", "Этап")}</label>
            <WiseSelect
              value={form.stage}
              onChange={(val) => setForm((p) => ({ ...p, stage: val }))}
              options={GOAL_STAGE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
          <div className={adminStyles.formField}>
            <label>{tr("Priority", "Приоритет")}</label>
            <WiseSelect
              value={form.priority}
              onChange={(val) => setForm((p) => ({ ...p, priority: val }))}
              options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
          <div className={adminStyles.formField}>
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
          <div className={adminStyles.formField}>
            <label>{tr("Target Date", "Целевая дата")}</label>
            <input
              type="date"
              value={form.targetDate}
              onChange={(e) => setForm((p) => ({ ...p, targetDate: e.target.value }))}
            />
          </div>
        </div>
        {isEditing && modalMode.editing.rawStatus !== "COMPLETED" && (
          <div className={adminStyles.formField}>
            <label>{tr("Status", "Статус")}</label>
            <WiseSelect
              value={form.status}
              onChange={(val) => setForm((p) => ({ ...p, status: val }))}
              options={GOAL_STATUS_OPTIONS.filter((o) => o.value !== "COMPLETED").map((o) => ({
                value: o.value,
                label: o.label,
              }))}
            />
          </div>
        )}
        <label className={styles.checkboxFieldRow}>
          <input
            type="checkbox"
            checked={Boolean(form.requireSequential)}
            onChange={(e) =>
              setForm((p) => ({ ...p, requireSequential: e.target.checked }))
            }
          />
          <span>
            {tr(
              "Require sequential milestone progression (lock next stages until prior is approved)",
              "Последовательное прохождение этапов (блокировать следующие до утверждения предыдущего)",
            )}
          </span>
        </label>
        {!isEditing && (
          <div className={adminStyles.formField}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <label style={{ margin: 0 }}>
                {tr("Initial Milestones with Tasks (optional)", "Начальные этапы с заданиями (опционально)")}
              </label>
              <button
                type="button"
                className={adminStyles.smallButton}
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    milestonesDraft: [
                      ...(p.milestonesDraft || []),
                      {
                        title: "",
                        dueAt: p.targetDate || "",
                        templateId: "",
                        templateTitle: "",
                        taskTitle: "",
                      },
                    ],
                  }))
                }
              >
                <Plus size={12} /> {tr("Add Milestone", "Добавить этап")}
              </button>
            </div>
            {(form.milestonesDraft || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 12, color: "var(--wise-muted)" }}>
                {tr(
                  "Optional: add milestones right away with tasks from the Unified Task Bank or custom tasks, or add them after creating the goal.",
                  "Опционально: добавьте этапы сразу с заданиями из единого банка заданий или вручную — либо добавьте их после создания цели.",
                )}
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(form.milestonesDraft || []).map((ms, idx) => (
                  <div
                    key={`goal-ms-${idx}`}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid var(--wise-border)",
                      background: "var(--wise-surface-alt)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        placeholder={tr(`Milestone #${idx + 1} title *`, `Этап №${idx + 1}: название *`)}
                        value={ms.title}
                        onChange={(e) =>
                          setForm((p) => {
                            const next = [...(p.milestonesDraft || [])];
                            next[idx] = { ...next[idx], title: e.target.value };
                            return { ...p, milestonesDraft: next };
                          })
                        }
                        style={{ flex: 2 }}
                      />
                      <input
                        type="date"
                        value={ms.dueAt || ""}
                        onChange={(e) =>
                          setForm((p) => {
                            const next = [...(p.milestonesDraft || [])];
                            next[idx] = { ...next[idx], dueAt: e.target.value };
                            return { ...p, milestonesDraft: next };
                          })
                        }
                        style={{ flex: 1 }}
                      />
                      <button
                        type="button"
                        className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            milestonesDraft: (p.milestonesDraft || []).filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        placeholder={tr("Initial task title (or pick from Task Bank) *", "Название задания (или выберите из банка) *")}
                        value={ms.taskTitle || ""}
                        onChange={(e) =>
                          setForm((p) => {
                            const next = [...(p.milestonesDraft || [])];
                            next[idx] = { ...next[idx], taskTitle: e.target.value };
                            return { ...p, milestonesDraft: next };
                          })
                        }
                        style={{ flex: 1, minWidth: 180 }}
                      />
                      <button
                        type="button"
                        className={adminStyles.smallButton}
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            pickingBankForMilestoneIdx:
                              p.pickingBankForMilestoneIdx === idx ? null : idx,
                          }))
                        }
                      >
                        <BookOpen size={12} /> {tr("Task Bank", "Банк заданий")}
                      </button>
                    </div>
                    {ms.templateId && (
                      <span style={{ fontSize: 11.5, color: "var(--wise-info-text)" }}>
                        {tr("Linked to Task Bank:", "Из банка заданий:")} {ms.templateTitle}
                      </span>
                    )}
                    {form.pickingBankForMilestoneIdx === idx && (
                      <TaskBankPicker
                        open
                        selectedTemplateId={ms.templateId || null}
                        onSelect={(tpl) =>
                          setForm((p) => {
                            const next = [...(p.milestonesDraft || [])];
                            next[idx] = {
                              ...next[idx],
                              title: next[idx].title || tpl.title,
                              templateId: tpl.id,
                              templateTitle: tpl.title,
                              taskTitle: tpl.title,
                            };
                            return {
                              ...p,
                              milestonesDraft: next,
                              pickingBankForMilestoneIdx: null,
                            };
                          })
                        }
                        onClose={() =>
                          setForm((p) => ({ ...p, pickingBankForMilestoneIdx: null }))
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className={adminStyles.modalActions}>
          <button type="button" className={adminStyles.secondaryButton} onClick={onClose}>
            {tr("Cancel", "Отмена")}
          </button>
          <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
            {busy ? tr("Saving...", "Сохранение...") : tr("Save Goal", "Сохранить")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function GoalMilestonesModal({
  goal,
  canEdit,
  onToggleMilestone,
  onEditMilestone,
  onOpenMilestoneDetail,
  onOpenAddMilestone,
  onArchiveMilestone,
  onClose,
  tr,
}) {
  if (!goal) return null;

  const isGoalApproved = goal.rawStatus === "COMPLETED";

  return (
    <Modal title={`${goal.title} — ${goal.studentName || ""}`} onClose={onClose} maxWidth={700}>
      <div className={styles.modalBody}>
        <div className={styles.badgeRow}>
          <StatusBadge value={goal.status} />
          <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>{goal.stage}</span>
          <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
            {tr("Weight", "Вес")}: {goal.weight}
          </span>
          <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
            {goal.progress}% {tr("approved", "утверждено")}
          </span>
          {goal.requireSequential && (
            <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
              <Lock size={11} /> {tr("Sequential", "Последовательно")}
            </span>
          )}
          {!canEdit && (
            <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
              <Lock size={11} /> {tr("Read-only", "Только чтение")}
            </span>
          )}
        </div>
        {goal.description && <p className={styles.goalDescription}>{goal.description}</p>}
        <div className={styles.milestonesList}>
          <div className={styles.milestoneRow}>
            <strong className={styles.milestonesHeading}>{tr("Milestones", "Этапы")}</strong>
            {canEdit && onOpenAddMilestone && (
              <button
                type="button"
                className={adminStyles.smallButton}
                onClick={() => onOpenAddMilestone(goal)}
              >
                <Plus size={12} />
                {tr("Add Milestone & Assignments", "Добавить этап и задания")}
              </button>
            )}
          </div>
          {goal.milestones.length === 0 ? (
            <p className={styles.emptyText}>{tr("No milestones yet.", "Этапов пока нет.")}</p>
          ) : (
            goal.milestones.map((m) => (
              <div key={m.id} className={styles.milestoneBlock}>
                <div className={styles.milestoneRow}>
                  <label
                    className={`${styles.milestoneLabel} ${
                      canEdit && !isGoalApproved && !m.isLocked ? styles.milestoneLabelEditable : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={m.completed}
                      disabled={!canEdit || isGoalApproved || m.isLocked}
                      onChange={() => onToggleMilestone(goal, m)}
                    />
                    <span className={m.completed ? styles.milestoneLabelDone : undefined}>
                      {m.title}
                    </span>
                    <StatusBadge value={m.status || "Not Started"} />
                    {m.isLegacyTitleOnly ? (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeWarning}`} style={{ fontSize: 10.5 }}>
                        {tr("Legacy · Add Task", "Устаревший · Добавьте задание")}
                      </span>
                    ) : (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`} style={{ fontSize: 10.5 }}>
                        {m.approvedTaskCount}/{m.taskCount} {tr("tasks", "заданий")} ({m.taskProgressPercent}%)
                      </span>
                    )}
                    {m.isLocked && (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
                        <Lock size={10} /> {tr("Locked", "Заблокирован")}
                      </span>
                    )}
                  </label>
                  <div className={styles.milestoneActions}>
                    {onOpenMilestoneDetail && (
                      <button
                        type="button"
                        className={
                          canEdit && ["SUBMITTED", "UNDER_REVIEW"].includes(m.rawStatus)
                            ? adminStyles.primaryButton
                            : adminStyles.smallButton
                        }
                        style={
                          canEdit && ["SUBMITTED", "UNDER_REVIEW"].includes(m.rawStatus)
                            ? { padding: "5px 10px", fontSize: 12 }
                            : undefined
                        }
                        onClick={() => onOpenMilestoneDetail(goal, m)}
                        title={tr("Open details, checklist & review", "Открыть детали, чек-лист и проверку")}
                      >
                        <Eye size={12} />{" "}
                        {canEdit && ["SUBMITTED", "UNDER_REVIEW"].includes(m.rawStatus)
                          ? tr("Review Submission", "Проверить")
                          : tr("Details", "Детали")}
                      </button>
                    )}
                    {canEdit && (
                      <>
                        {onEditMilestone && (
                          <button
                            type="button"
                            className={adminStyles.iconActionBtn}
                            onClick={() => onEditMilestone(goal, m)}
                            title={tr("Edit milestone, links, documents", "Редактировать этап, ссылки, документы")}
                          >
                            <Pencil size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={adminStyles.iconActionBtn}
                          onClick={() => onArchiveMilestone(goal, m)}
                          title={tr("Remove milestone", "Удалить этап")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {m.description && (
                  <p className={styles.milestoneMetaDesc}>{m.description}</p>
                )}
                {(m.submittedAt ||
                  m.submissionNote ||
                  ["SUBMITTED", "UNDER_REVIEW", "NEEDS_REVISION"].includes(m.rawStatus)) && (
                  <div className={styles.curatorSubmissionCompact}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <strong style={{ color: "var(--wise-navy)" }}>
                        {tr("Submitted by student:", "Отправлено студентом:")}
                      </strong>
                      <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                        {[
                          m.submittedDate ? `${tr("Date", "Дата")}: ${m.submittedDate}` : "",
                          m.links?.length ? `${m.links.length} ${tr("link(s)", "ссыл.")}` : "",
                          m.attachments?.length ? `${m.attachments.length} ${tr("file(s)", "файл.")}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    {m.submissionNote && (
                      <div style={{ color: "var(--wise-text)" }}>“{m.submissionNote}”</div>
                    )}
                  </div>
                )}
                <MilestoneAttachmentsBar milestone={m} tr={tr} />
              </div>
            ))
          )}
        </div>
        {canEdit && onOpenAddMilestone && (
          <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: 6 }}>
            <button
              type="button"
              className={adminStyles.primaryButton}
              onClick={() => onOpenAddMilestone(goal)}
            >
              <Plus size={14} />
              {tr("Add Task-Based Milestone", "Добавить этап с заданиями")}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function GoalReviewModal({
  reviewModal,
  reviewFeedback,
  setReviewFeedback,
  modalError,
  busy,
  onSubmit,
  onClose,
  tr,
}) {
  if (!reviewModal) return null;

  return (
    <Modal
      title={
        reviewModal.decision === "APPROVED"
          ? tr("Approve Goal Completion", "Подтвердить выполнение цели")
          : tr("Request Revision", "Отправить на доработку")
      }
      onClose={onClose}
    >
      <form className={adminStyles.formStack} onSubmit={onSubmit}>
        {modalError && <div className={styles.modalError}>{modalError}</div>}
        <p className={styles.reviewSubject}>
          <strong>{reviewModal.goal.title}</strong>
        </p>
        <div className={adminStyles.formField}>
          <label>{tr("Feedback", "Комментарий")}</label>
          <textarea
            rows={3}
            value={reviewFeedback}
            onChange={(e) => setReviewFeedback(e.target.value)}
          />
        </div>
        <div className={adminStyles.modalActions}>
          <button type="button" className={adminStyles.secondaryButton} onClick={onClose}>
            {tr("Cancel", "Отмена")}
          </button>
          <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
            {busy ? tr("Submitting...", "Отправка...") : tr("Confirm", "Подтвердить")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function GoalHistoryModal({ historyModal, onClose, locale, tr }) {
  if (!historyModal) return null;

  return (
    <Modal
      title={`${tr("Goal History", "История цели")}: ${historyModal.goal.title}`}
      onClose={onClose}
    >
      {historyModal.loading ? (
        <p className={styles.emptyText}>{tr("Loading history...", "Загрузка истории...")}</p>
      ) : historyModal.items.length === 0 ? (
        <p className={styles.emptyText}>{tr("No history entries yet.", "Записей истории пока нет.")}</p>
      ) : (
        <div className={adminStyles.listStack}>
          {historyModal.items.map((h) => (
            <div key={h.id} className={adminStyles.listItem}>
              <div>
                <div className={styles.historyHeaderRow}>
                  <strong>
                    v{h.planVersion} · {h.action}
                  </strong>
                  {h.previousStatus && h.newStatus && h.previousStatus !== h.newStatus && (
                    <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                      {h.previousStatus} → {h.newStatus}
                    </span>
                  )}
                </div>
                {h.feedback && <p className={styles.historyFeedback}>{h.feedback}</p>}
                <span className={styles.historyMeta}>
                  {[h.changedByName || "", h.createdAt ? formatDateTime(h.createdAt, locale) : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
