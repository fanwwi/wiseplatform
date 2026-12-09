"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  Lock,
  MessageSquareText,
  RefreshCw,
  Send,
  StickyNote,
  Tag,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { studentsApi } from "../../lib/services/studentsApi";

export const NOTE_CATEGORIES = [
  {
    value: "Missed Meeting",
    labelEn: "Missed Meeting",
    labelRu: "Пропустил встречу",
    bg: "var(--wise-danger-bg)",
    color: "var(--wise-danger-text)",
    border: "var(--wise-danger-border)",
  },
  {
    value: "Late",
    labelEn: "Late / Tardy",
    labelRu: "Опоздал",
    bg: "var(--wise-warning-bg)",
    color: "var(--wise-warning-text)",
    border: "var(--wise-warning-border)",
  },
  {
    value: "Broken Agreement",
    labelEn: "Broken Agreement",
    labelRu: "Нарушение договорённости",
    bg: "var(--wise-warning-bg)",
    color: "var(--wise-warning-text)",
    border: "var(--wise-warning-border)",
  },
  {
    value: "Academic Progress",
    labelEn: "Academic Progress",
    labelRu: "Учёба и прогресс",
    bg: "var(--wise-info-bg)",
    color: "var(--wise-info-text)",
    border: "var(--wise-info-border)",
  },
  {
    value: "Reminder",
    labelEn: "Reminder",
    labelRu: "Напоминание",
    bg: "var(--wise-purple-bg)",
    color: "var(--wise-purple-text)",
    border: "var(--wise-purple-border)",
  },
  {
    value: "General",
    labelEn: "General Note",
    labelRu: "Общая заметка",
    bg: "var(--wise-neutral-bg)",
    color: "var(--wise-neutral-text)",
    border: "var(--wise-neutral-border)",
  },
];

function getCategoryMeta(catValue) {
  return (
    NOTE_CATEGORIES.find((c) => c.value === catValue) ||
    NOTE_CATEGORIES[NOTE_CATEGORIES.length - 1]
  );
}

/**
 * Individual Student Notes panel (strictly per studentId — visible ONLY to this student,
 * their curator, and Admin; never shared across other students).
 * Creating a note automatically notifies both the Student and Admin.
 */
export default function StudentNotesIssuesPanel({
  studentId,
  mode, // "admin" | "primary-curator" | "curator" | "student"
  role,
  readOnly = false,
  onMutated,
}) {
  const { tr, lang } = useLanguage();
  const normalizedRole = String(mode || role || "student").toLowerCase();
  const isStudent = normalizedRole === "student";
  const isAdmin = normalizedRole === "admin";
  const canWrite =
    !readOnly &&
    !isStudent &&
    (isAdmin ||
      normalizedRole === "curator" ||
      normalizedRole === "primary-curator");

  const [notes, setNotes] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [noteCategory, setNoteCategory] = useState("General");
  const [noteBody, setNoteBody] = useState("");
  const [notePrivateOnly, setNotePrivateOnly] = useState(false);

  const reload = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    studentsApi
      .listSharedNotes(studentId)
      .then((list) => {
        if (!active) return;
        setNotes(Array.isArray(list) ? list : []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load notes.", "Не удалось загрузить заметки."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studentId, reloadTick, tr]);

  const visibleNotes = useMemo(() => {
    if (categoryFilter === "ALL") return notes;
    return notes.filter((n) => (n.category || "General") === categoryFilter);
  }, [notes, categoryFilter]);

  const handleCreateNote = async (e) => {
    e.preventDefault();
    if (!noteBody.trim() || !canWrite) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await studentsApi.createNote(studentId, {
        body: noteBody,
        category: noteCategory,
        // Admin checkbox => curatorOnly (notify Curator, hidden from student)
        // Curator checkbox => adminOnly (notify Admin, hidden from student)
        adminOnly: !isAdmin && notePrivateOnly,
        curatorOnly: isAdmin && notePrivateOnly,
      });
      setNoteBody("");
      const wasPrivate = notePrivateOnly;
      setNotePrivateOnly(false);
      setNotice(
        wasPrivate
          ? isAdmin
            ? tr(
                "Curator-only note saved — Curator has been notified (hidden from student).",
                "Заметка только для куратора сохранена — куратор уведомлён (скрыто от студента).",
              )
            : tr(
                "Admin-only note saved — Admin has been notified (hidden from student).",
                "Заметка только для админа сохранена — админ уведомлён (скрыто от студента).",
              )
          : tr(
              "Note saved — Student and staff have been notified.",
              "Заметка сохранена — уведомления отправлены студенту и куратору/админу.",
            ),
      );
      reload();
      if (typeof onMutated === "function") onMutated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not add note.", "Не удалось сохранить заметку."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <StickyNote size={18} color="var(--wise-accent-text)" />
            {tr("Personal Student Notes", "Индивидуальные заметки")}
          </h2>
          <p>
            {isStudent
              ? tr(
                  "Private notes written for you by your curator and admin. Only you, your curator, and admin can see these.",
                  "Личные заметки вашего куратора и администратора. Их видите только вы, ваш куратор и админ.",
                )
              : tr(
                  "Individual notes for this student only (visible strictly to this student, their curator, and Admin). Posting notifies both Student & Admin.",
                  "Индивидуальные заметки только для этого студента (видны только ему, куратору и админу). Новые заметки автоматически отправляют уведомления.",
                )}
          </p>
        </div>

        <button
          type="button"
          className={styles.secondaryButton}
          onClick={reload}
          disabled={loading}
        >
          <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
        </button>
      </div>

      {notice && (
        <div
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* Composer for Admin / Curator */}
      {canWrite && (
        <form
          onSubmit={handleCreateNote}
          style={{
            marginBottom: 18,
            padding: 16,
            borderRadius: 14,
            background: "var(--wise-surface-alt)",
            border: "1px solid var(--wise-border)",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div className={styles.formGrid}>
            <div className={styles.formGroup} style={{ margin: 0 }}>
              <label>{tr("Category *", "Категория *")}</label>
              <WiseSelect
                value={noteCategory}
                onChange={setNoteCategory}
                options={NOTE_CATEGORIES.map((c) => ({
                  value: c.value,
                  label: lang === "ru" ? c.labelRu : c.labelEn,
                }))}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                paddingBottom: 6,
              }}
            >
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  color: "var(--wise-text)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={notePrivateOnly}
                  onChange={(e) => setNotePrivateOnly(e.target.checked)}
                />
                <Lock size={13} />
                {isAdmin
                  ? tr(
                      "Curator-only (notify curator, hidden from student)",
                      "Только для куратора (уведомить куратора, скрыть от студента)",
                    )
                  : tr(
                      "Admin-only (notify admin, hidden from student)",
                      "Только для админа (уведомить админа, скрыть от студента)",
                    )}
              </label>
            </div>
          </div>

          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Note Details *", "Текст заметки *")}</label>
            <textarea
              rows={3}
              required
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder={tr(
                "e.g., Student missed Tuesday 1:1 meeting; rescheduled to Thursday 16:00...",
                "Напр.: Студент пропустил встречу во вторник; договорились перенести на четверг в 16:00...",
              )}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={busy || !noteBody.trim()}
            >
              <Send size={14} />
              {busy ? tr("Saving...", "Сохранение...") : tr("Add Note", "Добавить заметку")}
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Pills */}
      <div className={styles.filterGroup} style={{ marginBottom: 14, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`${styles.filterPill} ${categoryFilter === "ALL" ? styles.filterPillActive : ""}`}
          onClick={() => setCategoryFilter("ALL")}
        >
          {tr("All Notes", "Все заметки")} ({notes.length})
        </button>
        {NOTE_CATEGORIES.map((cat) => {
          const count = notes.filter((n) => (n.category || "General") === cat.value).length;
          return (
            <button
              key={cat.value}
              type="button"
              className={`${styles.filterPill} ${categoryFilter === cat.value ? styles.filterPillActive : ""}`}
              onClick={() => setCategoryFilter(cat.value)}
            >
              {lang === "ru" ? cat.labelRu : cat.labelEn}
              {count > 0 ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>

      {/* Notes Timeline */}
      {loading ? (
        <div className={styles.emptyState}>
          <MessageSquareText size={28} />
          <h3>{tr("Loading notes...", "Загрузка заметок...")}</h3>
        </div>
      ) : visibleNotes.length === 0 ? (
        <div className={styles.emptyState}>
          <StickyNote size={28} />
          <h3>{tr("No notes yet", "Заметок пока нет")}</h3>
          <p>
            {isStudent
              ? tr("Notes from your curator and admin will appear here.", "Здесь появятся личные заметки от вашего куратора и админа.")
              : tr("Add a categorized note above to record attendance, progress, or feedback.", "Добавьте первую заметку выше — она автоматически сохранится в профиле студента.")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {visibleNotes.map((note) => {
            const cat = getCategoryMeta(note.category || "General");
            return (
              <article
                key={note.id}
                style={{
                  padding: "14px 16px",
                  borderRadius: 14,
                  border: `1px solid ${
                    note.adminOnly
                      ? "var(--wise-warning-border)"
                      : note.curatorOnly
                        ? "var(--wise-purple-border)"
                        : "var(--wise-border)"
                  }`,
                  background: note.adminOnly
                    ? "var(--wise-warning-bg)"
                    : note.curatorOnly
                      ? "var(--wise-purple-bg)"
                      : "var(--wise-surface)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    marginBottom: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "3px 9px",
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: cat.bg,
                        color: cat.color,
                        border: `1px solid ${cat.border}`,
                      }}
                    >
                      <Tag size={11} />
                      {lang === "ru" ? cat.labelRu : cat.labelEn}
                    </span>
                    <strong style={{ fontSize: 13.5, color: "var(--wise-navy)" }}>
                      {note.author?.fullName || tr("Staff", "Сотрудник")}
                    </strong>
                    {note.adminOnly && (
                      <span className={`${styles.badge} ${styles.badgeWarning}`}>
                        <Lock size={10} style={{ marginRight: 4 }} />
                        {tr("Admin-only (hidden from student)", "Только админу (скрыто от студента)")}
                      </span>
                    )}
                    {note.curatorOnly && (
                      <span
                        className={`${styles.badge}`}
                        style={{
                          background: "var(--wise-purple-bg)",
                          color: "var(--wise-purple-text)",
                          border: "1px solid var(--wise-purple-border)",
                        }}
                      >
                        <Lock size={10} style={{ marginRight: 4 }} />
                        {tr("Curator-only (hidden from student)", "Только куратору (скрыто от студента)")}
                      </span>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 11.5,
                      color: "var(--wise-muted)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Clock size={12} />
                    {note.createdAt ? new Date(note.createdAt).toLocaleString() : ""}
                  </span>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: 13.5,
                    color: "var(--wise-text)",
                    lineHeight: 1.55,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {note.body}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
