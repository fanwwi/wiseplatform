"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckSquare,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Square,
  StickyNote,
  Trash2,
} from "lucide-react";

import adminStyles from "../../../../app/admin/Admin.module.css";
import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime, formatShortDate } from "../../../../lib/formatters";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import modalStyles from "../MeetingDetailsModal/MeetingDetailsModal.module.css";

function toDateInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

/**
 * Private Advisor (Curator / Mentor / Admin) Post-Meeting Tasks & Notes Panel.
 * Allows staff to create, organize, and track personal tasks and notes left for themselves
 * after meetings. Strictly private — never visible to students.
 */
export default function AdvisorTasksPanel({
  meetings = [],
  viewerTimezone,
  reloadKey = 0,
  onOpenMeetingById,
  onTasksCountChange,
}) {
  const { tr, lang } = useLanguage();
  const [tasks, setTasks] = useState([]);
  const [loadedKey, setLoadedKey] = useState(-1);
  const [localReload, setLocalReload] = useState(0);
  const [statusFilter, setStatusFilter] = useState("OPEN"); // "OPEN" | "COMPLETED" | "ALL"
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState(null); // null or { id?, title, notes, meetingId, dueDate, priority }

  const fetchKey = reloadKey * 1000 + localReload;
  const loading = loadedKey !== fetchKey;

  useEffect(() => {
    let active = true;
    meetingsApi
      .listStaffTasks()
      .then((list) => {
        if (!active) return;
        setTasks(list);
        onTasksCountChange?.(list.filter((t) => !t.isCompleted).length);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err?.message ||
            tr(
              "Failed to load advisor tasks and notes.",
              "Не удалось загрузить задачи и заметки наставника.",
            ),
        );
      })
      .finally(() => {
        if (active) setLoadedKey(fetchKey);
      });
    return () => {
      active = false;
    };
  }, [fetchKey, onTasksCountChange, tr]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const refresh = useCallback(() => {
    setLocalReload((n) => n + 1);
  }, []);

  const openCount = useMemo(
    () => tasks.filter((t) => !t.isCompleted).length,
    [tasks],
  );
  const completedCount = tasks.length - openCount;

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter === "OPEN" && t.isCompleted) return false;
      if (statusFilter === "COMPLETED" && !t.isCompleted) return false;
      if (q) {
        const hay = `${t.title} ${t.notes} ${t.meetingTitle} ${t.studentName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [search, statusFilter, tasks]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form || !form.title.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        title: form.title.trim(),
        notes: form.notes,
        dueAt: form.dueDate
          ? new Date(`${form.dueDate}T23:59:00.000Z`).toISOString()
          : null,
        priority: form.priority || "MEDIUM",
        ...(form.id ? {} : { meetingId: form.meetingId || undefined }),
      };
      if (form.id) {
        await meetingsApi.updateStaffTask(form.id, payload);
        setNotice(tr("Advisor task updated.", "Задача наставника обновлена."));
      } else {
        await meetingsApi.createStaffTask(payload);
        setNotice(tr("Advisor task saved.", "Задача наставника сохранена."));
      }
      setForm(null);
      refresh();
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to save advisor task.", "Не удалось сохранить задачу."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleComplete = async (task) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await meetingsApi.updateStaffTask(task.id, {
        isCompleted: !task.isCompleted,
      });
      refresh();
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to update task status.", "Не удалось обновить статус задачи."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (task) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await meetingsApi.deleteStaffTask(task.id);
      setNotice(tr("Advisor task deleted.", "Задача наставника удалена."));
      refresh();
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to delete advisor task.", "Не удалось удалить задачу."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={adminStyles.panel} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className={adminStyles.panelHeader}>
        <div>
          <h2 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <StickyNote size={18} />
            {tr("Advisor Tasks & Notes", "Задачи и заметки наставника")}
          </h2>
          <p style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Lock size={12} />
            {tr(
              "Private post-meeting tasks and personal notes for yourself (Curator / Mentor). Never visible to students.",
              "Личные задачи и заметки для себя после встреч (для куратора или ментора). Скрыты от студентов.",
            )}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={adminStyles.secondaryButton}
            disabled={loading || busy}
            onClick={refresh}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          {!form && (
            <button
              type="button"
              className={adminStyles.primaryButton}
              onClick={() =>
                setForm({
                  title: "",
                  notes: "",
                  meetingId: "",
                  dueDate: "",
                  priority: "MEDIUM",
                })
              }
            >
              <Plus size={14} /> {tr("Add Task / Note", "Добавить задачу / заметку")}
            </button>
          )}
        </div>
      </div>

      {notice && <div className={modalStyles.sectionBannerSuccess}>{notice}</div>}
      {error && <div className={modalStyles.sectionBannerError}>{error}</div>}

      {/* Filter & search bar */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[
            { id: "OPEN", en: `Open (${openCount})`, ru: `Активные (${openCount})` },
            { id: "COMPLETED", en: `Completed (${completedCount})`, ru: `Выполненные (${completedCount})` },
            { id: "ALL", en: `All (${tasks.length})`, ru: `Все (${tasks.length})` },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`${adminStyles.filterPill} ${
                statusFilter === pill.id ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => setStatusFilter(pill.id)}
            >
              {tr(pill.en, pill.ru)}
            </button>
          ))}
        </div>

        <div
          className={adminStyles.searchInputWrap}
          style={{ marginLeft: "auto", maxWidth: 280, flex: "1 1 200px" }}
        >
          <Search size={13} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Search tasks, notes, or student...", "Поиск задач, заметок, студента...")}
          />
        </div>
      </div>

      {/* Create / Edit form */}
      {form && (
        <form onSubmit={handleSave} className={modalStyles.itemCard}>
          <div className={modalStyles.field}>
            <label className={modalStyles.fieldLabel}>
              {tr("Task or Note Title *", "Заголовок задачи или заметки *")}
            </label>
            <input
              required
              className={modalStyles.input}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={tr(
                "e.g. Send scholarship links to student / Follow up on essay draft",
                "Например: Отправить студенту ссылки на стипендии / Проверить эссе к пятнице",
              )}
            />
          </div>

          <div className={modalStyles.field}>
            <label className={modalStyles.fieldLabel}>
              {tr("Notes & Details (optional)", "Заметки и детали (необязательно)")}
            </label>
            <textarea
              className={modalStyles.textarea}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={tr(
                "Personal reminders, links to prepare, next meeting agenda...",
                "Личные напоминания, что подготовить к следующей встрече...",
              )}
            />
          </div>

          <div className={modalStyles.row2}>
            <div className={modalStyles.field}>
              <label className={modalStyles.fieldLabel}>
                {tr("Due Date (optional)", "Срок (необязательно)")}
              </label>
              <input
                type="date"
                className={modalStyles.input}
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>

            <div className={modalStyles.field}>
              <label className={modalStyles.fieldLabel}>
                {tr("Priority", "Приоритет")}
              </label>
              <select
                className={modalStyles.select}
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                <option value="LOW">{tr("Low", "Низкий")}</option>
                <option value="MEDIUM">{tr("Medium", "Средний")}</option>
                <option value="HIGH">{tr("High", "Высокий")}</option>
              </select>
            </div>
          </div>

          {!form.id && meetings.length > 0 && (
            <div className={modalStyles.field}>
              <label className={modalStyles.fieldLabel}>
                {tr("Linked Meeting (optional)", "Связанная встреча (необязательно)")}
              </label>
              <select
                className={modalStyles.select}
                value={form.meetingId}
                onChange={(e) => setForm({ ...form, meetingId: e.target.value })}
              >
                <option value="">
                  {tr("Standalone (not linked to a specific meeting)", "Без привязки к встрече")}
                </option>
                {meetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                    {m.studentName ? ` — ${m.studentName}` : ""}
                    {m.scheduledStartAt
                      ? ` (${formatDateTime(m.scheduledStartAt, lang, viewerTimezone)})`
                      : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={modalStyles.actions}>
            <button
              type="button"
              className={adminStyles.secondaryButton}
              onClick={() => setForm(null)}
            >
              {tr("Cancel", "Отмена")}
            </button>
            <button
              type="submit"
              className={adminStyles.primaryButton}
              disabled={busy}
            >
              <Save size={14} />{" "}
              {form.id
                ? tr("Save Changes", "Сохранить изменения")
                : tr("Save Task / Note", "Сохранить")}
            </button>
          </div>
        </form>
      )}

      {/* List */}
      {loading ? (
        <div className={modalStyles.emptyCard}>
          {tr("Loading advisor tasks & notes...", "Загрузка задач и заметок наставника...")}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className={modalStyles.emptyCard}>
          {tasks.length === 0
            ? tr(
                "No personal advisor tasks or notes yet. Leave yourself a reminder after any meeting or add one here.",
                "Личных задач и заметок пока нет. Вы можете оставлять их для себя после любой встречи или добавить прямо здесь.",
              )
            : tr(
                "No advisor tasks match the selected filter.",
                "Нет задач, подходящих под выбранный фильтр.",
              )}
        </div>
      ) : (
        <div className={modalStyles.cardList}>
          {filteredTasks.map((task) => (
            <div key={task.id} className={modalStyles.itemCard}>
              <div className={modalStyles.itemCardHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => void handleToggleComplete(task)}
                    disabled={busy}
                    style={{
                      border: 0,
                      background: "transparent",
                      cursor: "pointer",
                      padding: 0,
                      color: task.isCompleted
                        ? "var(--wise-success-text)"
                        : "var(--wise-muted)",
                    }}
                    title={
                      task.isCompleted
                        ? tr("Mark incomplete", "Вернуть в активные")
                        : tr("Mark complete", "Отметить выполненной")
                    }
                  >
                    {task.isCompleted ? <CheckSquare size={17} /> : <Square size={17} />}
                  </button>
                  <span
                    className={modalStyles.itemTitle}
                    style={
                      task.isCompleted
                        ? { textDecoration: "line-through", opacity: 0.7 }
                        : undefined
                    }
                  >
                    {task.title}
                  </span>
                </div>

                <div className={modalStyles.itemMeta}>
                  <StatusBadge value={task.priority} />
                  <span className={modalStyles.draftPill}>
                    <Lock size={10} style={{ marginRight: 3, verticalAlign: "-1px" }} />
                    {tr("Private", "Личное")}
                  </span>
                </div>
              </div>

              {task.notes && (
                <p className={modalStyles.blockText}>{task.notes}</p>
              )}

              <div className={modalStyles.itemMeta} style={{ justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <span>
                    {task.dueAt
                      ? `${tr("Due:", "Срок:")} ${formatShortDate(task.dueAt, lang)}`
                      : tr("No due date", "Без срока")}
                  </span>
                  {task.studentName && (
                    <span>
                      · {tr("Student:", "Студент:")} <strong>{task.studentName}</strong>
                    </span>
                  )}
                  {task.meetingId && (
                    <button
                      type="button"
                      className={adminStyles.smallButton}
                      onClick={() => onOpenMeetingById?.(task.meetingId, "staff-tasks")}
                    >
                      <Calendar size={12} />
                      {task.meetingTitle || tr("Open meeting", "Открыть встречу")}
                      <ExternalLink size={11} />
                    </button>
                  )}
                </div>

                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={busy}
                    onClick={() =>
                      setForm({
                        id: task.id,
                        title: task.title,
                        notes: task.notes || "",
                        meetingId: task.meetingId || "",
                        dueDate: toDateInputValue(task.dueAt),
                        priority: task.rawPriority || "MEDIUM",
                      })
                    }
                  >
                    <Pencil size={12} /> {tr("Edit", "Изменить")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={busy}
                    onClick={() => void handleDelete(task)}
                    style={{ color: "var(--wise-danger-text)" }}
                  >
                    <Trash2 size={12} /> {tr("Delete", "Удалить")}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
