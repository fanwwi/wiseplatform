"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  History,
  Plus,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { deadlinesApi } from "../../lib/services/deadlinesApi";

export default function StudentDeadlinesPanel({
  studentId,
  readOnly = false,
  onMutated,
}) {
  const { user } = useAuth();
  const { tr } = useLanguage();
  const effectiveRole = user?.role || "";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "Application",
    dueAt: "",
    isUrgent: false,
    notes: "",
  });

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [newDueAt, setNewDueAt] = useState("");
  const [reason, setReason] = useState("");
  const [historyTarget, setHistoryTarget] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const canManageDeadline = (dl) => {
    if (readOnly) return false;
    if (effectiveRole === "ADMIN") return true;
    if (effectiveRole === "CURATOR") return dl.ownerRole !== "MENTOR";
    if (effectiveRole === "MENTOR") return dl.ownerRole !== "CURATOR";
    return false;
  };

  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    deadlinesApi
      .listByStudent(studentId)
      .then((list) => {
        if (!active) return;
        setItems(list);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : tr("Failed to load deadlines.", "Не удалось загрузить дедлайны."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studentId, reloadTick, tr]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.dueAt) return;
    setBusy(true);
    setModalError("");
    try {
      await deadlinesApi.create({ ...form, studentId });
      setShowAdd(false);
      setForm({ title: "", category: "Application", dueAt: "", isUrgent: false, notes: "" });
      await load();
      onMutated?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Failed to create deadline.", "Не удалось создать дедлайн."));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleComplete = async (dl) => {
    if (!canManageDeadline(dl)) return;
    setBusy(true);
    setError("");
    try {
      await deadlinesApi.update(dl.id, { isCompleted: !dl.isCompleted });
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to update deadline.", "Не удалось обновить дедлайн."));
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || !newDueAt || !reason.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await deadlinesApi.reschedule(rescheduleTarget.id, { newDueAt, reason });
      setRescheduleTarget(null);
      setNewDueAt("");
      setReason("");
      await load();
      onMutated?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Failed to reschedule deadline.", "Не удалось перенести дедлайн."));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || !canManageDeadline(archiveTarget)) return;
    setBusy(true);
    setError("");
    try {
      await deadlinesApi.archive(archiveTarget.id);
      setArchiveTarget(null);
      await load();
      onMutated?.();
    } catch (err) {
      setArchiveTarget(null);
      setError(err instanceof Error ? err.message : tr("Failed to archive deadline.", "Не удалось архивировать дедлайн."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>
            {tr("Deadlines & Reschedule History", "Дедлайны и история переносов")}
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
            {tr(
              "All reschedules require a mandatory reason and preserve the initial deadline date.",
              "Все переносы требуют обязательной причины и сохраняют исходную дату.",
            )}
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => {
              setModalError("");
              setShowAdd(true);
            }}
          >
            <Plus size={14} />
            {tr("Add Deadline", "Добавить дедлайн")}
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading ? (
        <p style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Loading deadlines...", "Загрузка дедлайнов...")}</p>
      ) : items.length === 0 ? (
        <div className={styles.emptyState}>
          <CalendarClock size={28} />
          <h3>{tr("No deadlines recorded", "Дедлайнов пока нет")}</h3>
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{tr("Title", "Название")}</th>
                <th>{tr("Category", "Категория")}</th>
                <th>{tr("Current Due", "Текущий срок")}</th>
                <th>{tr("Initial Due", "Исходный срок")}</th>
                <th>{tr("Status", "Статус")}</th>
                <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((dl) => (
                <tr key={dl.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{dl.title}</div>
                    {dl.notes && (
                      <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{dl.notes}</div>
                    )}
                  </td>
                  <td>{dl.category}</td>
                  <td>
                    <strong>{dl.date}</strong>
                    {dl.rescheduleCount > 0 && (
                      <div style={{ fontSize: 11, color: "var(--wise-warning-text)" }}>
                        {tr(`Rescheduled ${dl.rescheduleCount}x`, `Перенесён ${dl.rescheduleCount}×`)}
                      </div>
                    )}
                  </td>
                  <td style={{ color: "var(--wise-muted)" }}>{dl.initialDate}</td>
                  <td>
                    {dl.isCompleted ? (
                      <StatusBadge value="Completed" />
                    ) : dl.isOverdue ? (
                      <StatusBadge value="Overdue" />
                    ) : dl.isUrgent ? (
                      <StatusBadge value="Urgent" />
                    ) : (
                      <StatusBadge value="Pending" />
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      {dl.history?.length > 0 && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => setHistoryTarget(dl)}
                          title={tr("Reschedule history", "История переносов")}
                        >
                          <History size={13} /> {dl.history.length}
                        </button>
                      )}
                      {canManageDeadline(dl) && (
                        <>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={busy}
                            onClick={() => handleToggleComplete(dl)}
                            title={dl.isCompleted ? tr("Reopen", "Вернуть в работу") : tr("Mark completed", "Отметить выполненным")}
                          >
                            <CheckCircle2 size={13} />
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={busy}
                            onClick={() => {
                              setModalError("");
                              setRescheduleTarget(dl);
                              setNewDueAt(dl.date || "");
                              setReason("");
                            }}
                          >
                            <CalendarClock size={13} />
                            {tr("Reschedule", "Перенести")}
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={busy}
                            onClick={() => setArchiveTarget(dl)}
                            title={tr("Archive", "Архив")}
                          >
                            <Archive size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && (
        <Modal
          title={tr("Add Student Deadline", "Добавить дедлайн")}
          onClose={() => {
            setModalError("");
            setShowAdd(false);
          }}
          maxWidth={500}
        >
          <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {modalError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            <div className={styles.formGroup}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>{tr("Category", "Категория")}</label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Due Date *", "Срок *")}</label>
                <input
                  type="date"
                  required
                  value={form.dueAt}
                  onChange={(e) => setForm((f) => ({ ...f, dueAt: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Notes", "Заметки")}</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={form.isUrgent}
                onChange={(e) => setForm((f) => ({ ...f, isUrgent: e.target.checked }))}
              />
              {tr("Mark as urgent", "Отметить как срочный")}
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAdd(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Create Deadline", "Создать")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {rescheduleTarget && (
        <Modal
          title={`${tr("Reschedule Deadline", "Перенести дедлайн")}: ${rescheduleTarget.title}`}
          onClose={() => {
            setModalError("");
            setRescheduleTarget(null);
          }}
          maxWidth={480}
        >
          <form onSubmit={handleReschedule} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {modalError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            <div style={{ fontSize: 12.5, color: "var(--wise-text-secondary)" }}>
              {tr("Current due date", "Текущий срок")}: <strong>{rescheduleTarget.date}</strong> ·{" "}
              {tr("Initial", "Исходный")}: <strong>{rescheduleTarget.initialDate}</strong>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("New Due Date *", "Новая дата *")}</label>
              <input
                type="date"
                required
                value={newDueAt}
                onChange={(e) => setNewDueAt(e.target.value)}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Mandatory Reason *", "Обязательная причина переноса *")}</label>
              <textarea
                rows={3}
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={tr("Explain why this deadline is being moved...", "Укажите причину переноса срока...")}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setRescheduleTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy || !reason.trim()}>
                {busy ? tr("Updating...", "Обновление...") : tr("Confirm Reschedule", "Подтвердить перенос")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {historyTarget && (
        <Modal
          title={`${tr("Reschedule History", "История переносов")}: ${historyTarget.title}`}
          onClose={() => setHistoryTarget(null)}
          maxWidth={520}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {(historyTarget.history || []).map((h) => (
              <div
                key={h.id}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 700 }}>
                  {h.previousDate} → {h.newDate}
                </div>
                <div style={{ marginTop: 4 }}>{h.reason}</div>
                <div style={{ marginTop: 4, fontSize: 11.5, color: "var(--wise-muted)" }}>
                  {h.changedByName} · {h.changedAt ? new Date(h.changedAt).toLocaleString() : ""}
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {archiveTarget && (
        <ConfirmDialog
          title={tr("Archive Deadline", "Архивировать дедлайн")}
          message={tr(
            `Archive "${archiveTarget.title}"?`,
            `Архивировать дедлайн «${archiveTarget.title}»?`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
          danger
          busy={busy}
          onConfirm={handleConfirmArchive}
          onCancel={() => setArchiveTarget(null)}
        />
      )}
    </div>
  );
}
