"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertOctagon, Archive, CheckCircle2, Plus } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import { issuesApi } from "../../lib/services/issuesApi";

const ISSUE_CATEGORIES = [
  { value: "MISSED_MEETING", label: "Missed Meeting" },
  { value: "BROKEN_AGREEMENT", label: "Broken Agreement" },
  { value: "REPEATED_RESUBMISSION", label: "Repeated Resubmission" },
  { value: "OVERDUE_ESCALATION", label: "Overdue Escalation" },
  { value: "OTHER_ISSUE", label: "Other Issue" },
];

export default function StudentIssuesPanel({
  studentId,
  readOnly = false,
  onMutated,
}) {
  const { tr } = useLanguage();
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    category: "MISSED_MEETING",
    severity: "MEDIUM",
    title: "",
    description: "",
    curatorComment: "",
    nextAction: "",
  });

  const [editTarget, setEditTarget] = useState(null);
  const [editStatus, setEditStatus] = useState("OPEN");
  const [editNextAction, setEditNextAction] = useState("");
  const [editComment, setEditComment] = useState("");

  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    issuesApi
      .listByStudent(studentId)
      .then((list) => {
        if (!active) return;
        setIssues(list);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : tr("Failed to load issues.", "Не удалось загрузить инциденты."));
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
    if (!form.title.trim()) return;
    setBusy(true);
    setError("");
    try {
      await issuesApi.create({ ...form, studentId });
      setShowAdd(false);
      setForm({
        category: "MISSED_MEETING",
        severity: "MEDIUM",
        title: "",
        description: "",
        curatorComment: "",
        nextAction: "",
      });
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setError("");
    try {
      await issuesApi.update(editTarget.id, {
        status: editStatus,
        nextAction: editNextAction,
        comment: editComment,
      });
      setEditTarget(null);
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (issue) => {
    setBusy(true);
    try {
      await issuesApi.archive(issue.id);
      await load();
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>
            {tr("Internal Student Issues & Escalations", "Внутренние проблемы и эскалации")}
          </h3>
          <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
            {tr(
              "Strictly staff-only. Students can never view internal issues or escalation history.",
              "Только для персонала. Студенты никогда не видят внутренние инциденты.",
            )}
          </p>
        </div>
        {!readOnly && (
          <button type="button" className={styles.primaryButton} onClick={() => setShowAdd(true)}>
            <Plus size={14} />
            {tr("Report Issue", "Зафиксировать инцидент")}
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading ? (
        <p style={{ color: "var(--wise-muted)", fontSize: 13 }}>{tr("Loading issues...", "Загрузка...")}</p>
      ) : issues.length === 0 ? (
        <div className={styles.emptyState}>
          <AlertOctagon size={28} />
          <h3>{tr("No issues logged", "Инцидентов не зафиксировано")}</h3>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {issues.map((iss) => (
            <div
              key={iss.id}
              style={{
                padding: 14,
                borderRadius: 12,
                border: "1px solid var(--wise-border)",
                background: "var(--wise-surface)",
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                alignItems: "flex-start",
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 14.5 }}>{iss.title}</strong>
                  <StatusBadge value={iss.status} />
                  <StatusBadge value={iss.severity} />
                  <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{iss.category}</span>
                </div>
                {iss.description && (
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                    {iss.description}
                  </p>
                )}
                {iss.nextAction && (
                  <div style={{ marginTop: 6, fontSize: 12.5, color: "var(--wise-accent-text)", fontWeight: 600 }}>
                    {tr("Next action", "Следующий шаг")}: {iss.nextAction}
                  </div>
                )}
                <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--wise-muted)" }}>
                  {tr("Reported by", "Автор")}: {iss.reportedByName} · {iss.createdDate}
                  {iss.resolvedByName && ` · ${tr("Resolved by", "Решил")}: ${iss.resolvedByName}`}
                </div>
              </div>
              {!readOnly && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => {
                      setEditTarget(iss);
                      setEditStatus(iss.rawStatus);
                      setEditNextAction(iss.nextAction || "");
                      setEditComment("");
                    }}
                  >
                    <CheckCircle2 size={13} />
                    {tr("Update", "Обновить")}
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => handleArchive(iss)}
                    disabled={busy}
                  >
                    <Archive size={13} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showAdd && (
        <Modal
          title={tr("Log Student Issue", "Новый инцидент")}
          onClose={() => setShowAdd(false)}
          maxWidth={520}
        >
          <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                >
                  {ISSUE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Severity", "Серьёзность")}</label>
                <select
                  value={form.severity}
                  onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value }))}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </div>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Issue Title *", "Заголовок *")}</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Details", "Описание")}</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Next Action", "Следующий шаг")}</label>
              <input
                type="text"
                value={form.nextAction}
                onChange={(e) => setForm((f) => ({ ...f, nextAction: e.target.value }))}
                placeholder={tr("e.g., Schedule parent check-in call", "Напр., Назначить звонок с родителями")}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAdd(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Log Issue", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editTarget && (
        <Modal
          title={`${tr("Update Issue", "Обновить инцидент")}: ${editTarget.title}`}
          onClose={() => setEditTarget(null)}
          maxWidth={480}
        >
          <form onSubmit={handleUpdate} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className={styles.formGroup}>
              <label>{tr("Status", "Статус")}</label>
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                <option value="OPEN">Open</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="RESOLVED">Resolved</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Next Action", "Следующий шаг")}</label>
              <input
                type="text"
                value={editNextAction}
                onChange={(e) => setEditNextAction(e.target.value)}
              />
            </div>
            <div className={styles.formGroup}>
              <label>{tr("Audit Comment", "Комментарий для истории")}</label>
              <textarea
                rows={2}
                value={editComment}
                onChange={(e) => setEditComment(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Updating...", "Сохранение...") : tr("Save Update", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
