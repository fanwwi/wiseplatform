"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  AlertCircle,
  CheckCircle2,
  Plus,
  Search,
  List,
  CalendarDays,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CalendarPlus,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const TODAY_ISO = "2026-12-01";

function analyzeDate(dateStr, tr) {
  const date = new Date(`${dateStr}T12:00:00`);
  const today = new Date(`${TODAY_ISO}T12:00:00`);
  const diffDays = Math.ceil((date - today) / (1000 * 60 * 60 * 24));
  const isOverdue = diffDays < 0;
  const isNext3Days = diffDays >= 0 && diffDays <= 3;

  return {
    day: String(date.getDate()).padStart(2, "0"),
    month: date
      .toLocaleDateString(tr ? tr("en-US", "ru-RU") : "en-US", { month: "short" })
      .replace(".", "")
      .toUpperCase(),
    diffDays,
    isOverdue,
    isNext3Days,
    label: !tr
      ? `${diffDays}d`
      : isOverdue
        ? tr(`${Math.abs(diffDays)}d overdue`, `Просрочено на ${Math.abs(diffDays)} дн.`)
        : diffDays === 0
          ? tr("Due today", "Срок сегодня")
          : tr(`In ${diffDays}d`, `Через ${diffDays} дн.`),
  };
}

const emptyDeadlineForm = {
  title: "",
  studentId: "",
  category: "Essay Writing",
  date: "2026-12-04",
  urgent: true,
  notes: "",
};

export default function AdminDeadlinesPage() {
  const {
    deadlines,
    students,
    addDeadline,
    updateDeadline,
    rescheduleDeadline,
    toggleDeadlineComplete,
    deleteDeadline,
  } = useAdmin();
  const { tr } = useLanguage();

  const [viewMode, setViewMode] = useState("list");
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [calMonth, setCalMonth] = useState({ year: 2026, month: 11 }); // Dec 2026 (0-indexed)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState(emptyDeadlineForm);

  const filteredDeadlines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...deadlines]
      .sort((a, b) => a.date.localeCompare(b.date))
      .filter((item) => {
        const meta = analyzeDate(item.date);
        const studentName =
          students.find((s) => s.id === item.studentId)?.name || "";
        const matchesFilter =
          filter === "All"
            ? true
            : filter === "Upcoming"
              ? !item.completed && !meta.isOverdue
              : filter === "Overdue"
                ? !item.completed && meta.isOverdue
                : item.completed;
        const matchesSearch =
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          studentName.toLowerCase().includes(q);
        return matchesFilter && matchesSearch;
      });
  }, [deadlines, students, filter, search]);

  const upcomingCount = deadlines.filter(
    (d) => !d.completed && !analyzeDate(d.date).isOverdue,
  ).length;
  const overdueCount = deadlines.filter(
    (d) => !d.completed && analyzeDate(d.date).isOverdue,
  ).length;
  const completedCount = deadlines.filter((d) => d.completed).length;

  const calendarDays = useMemo(() => {
    const firstDay = new Date(calMonth.year, calMonth.month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday start
    const daysInMonth = new Date(
      calMonth.year,
      calMonth.month + 1,
      0,
    ).getDate();

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ empty: true, key: `pre-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calMonth.year}-${String(calMonth.month + 1).padStart(
        2,
        "0",
      )}-${String(day).padStart(2, "0")}`;
      const items = filteredDeadlines.filter((d) => d.date === iso);
      cells.push({ day, iso, items, key: iso });
    }
    return cells;
  }, [calMonth, filteredDeadlines]);

  function openCreate(prefillDate = "2026-12-04") {
    setForm({
      ...emptyDeadlineForm,
      date: prefillDate,
      studentId: students[0]?.id || "",
    });
    setShowCreateModal(true);
  }

  function openEdit(item) {
    setForm({
      title: item.title,
      studentId: item.studentId,
      category: item.category,
      date: item.date,
      urgent: item.urgent,
      notes: item.notes || "",
    });
    setEditTarget(item);
  }

  function shiftMonth(delta) {
    setCalMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  const monthLabel = new Date(
    calMonth.year,
    calMonth.month,
    1,
  ).toLocaleDateString(tr("en-US", "ru-RU"), { month: "long", year: "numeric" });

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("TIMELINE CONTROL", "КОНТРОЛЬ СРОКОВ")}
          </div>
          <h1>{tr("Deadlines", "Дедлайны")}</h1>
          <p>
            {tr(
              "Track upcoming, overdue, and completed student deadlines. Deadlines within the next 3 days are highlighted automatically.",
              "Отслеживайте предстоящие, просроченные и выполненные дедлайны студентов. Сроки в ближайшие 3 дня подсвечиваются автоматически.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <div
            style={{
              display: "inline-flex",
              padding: 3,
              borderRadius: 10,
              border: "1px solid #e8edf5",
              background: "#ffffff",
            }}
          >
            <button
              type="button"
              className={`${styles.filterPill} ${
                viewMode === "list" ? styles.filterPillActive : ""
              }`}
              onClick={() => setViewMode("list")}
            >
              <List size={14} />
              {tr("List View", "Список")}
            </button>
            <button
              type="button"
              className={`${styles.filterPill} ${
                viewMode === "calendar" ? styles.filterPillActive : ""
              }`}
              onClick={() => setViewMode("calendar")}
            >
              <CalendarDays size={14} />
              {tr("Calendar View", "Календарь")}
            </button>
          </div>

          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => openCreate()}
          >
            <Plus size={16} />
            {tr("Add deadline", "Добавить дедлайн")}
          </button>
        </div>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <CalendarClock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Upcoming Deadlines", "Предстоящие дедлайны")}</span>
            <strong>{upcomingCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue Deadlines", "Просроченные дедлайны")}</span>
            <strong>{overdueCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Completed Deadlines", "Завершённые дедлайны")}</span>
            <strong>{completedCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              { id: "All", label: tr("All", "Все") },
              { id: "Upcoming", label: tr("Upcoming Deadlines", "Предстоящие") },
              { id: "Overdue", label: tr("Overdue Deadlines", "Просроченные") },
              { id: "Completed", label: tr("Completed Deadlines", "Завершённые") },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`${styles.filterPill} ${
                  filter === tab.id ? styles.filterPillActive : ""
                }`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder={tr("Search deadline or student...", "Поиск дедлайна или студента...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {viewMode === "calendar" ? (
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 20px",
              }}
            >
              <strong style={{ color: "#172b4d", fontSize: 15 }}>
                {monthLabel}
              </strong>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={styles.iconActionBtn}
                  onClick={() => shiftMonth(-1)}
                  aria-label={tr("Previous month", "Предыдущий месяц")}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className={styles.iconActionBtn}
                  onClick={() => shiftMonth(1)}
                  aria-label={tr("Next month", "Следующий месяц")}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>

            <div className={styles.calendarScrollWrap}>
            <div className={styles.calendarGrid}>
              {[
                tr("Mon", "Пн"),
                tr("Tue", "Вт"),
                tr("Wed", "Ср"),
                tr("Thu", "Чт"),
                tr("Fri", "Пт"),
                tr("Sat", "Сб"),
                tr("Sun", "Вс"),
              ].map((d) => (
                <div className={styles.calendarWeekday} key={d}>
                  {d}
                </div>
              ))}
              {calendarDays.map((cell) =>
                cell.empty ? (
                  <div
                    key={cell.key}
                    className={`${styles.calendarCell} ${styles.calendarCellMuted}`}
                  />
                ) : (
                  <div key={cell.key} className={styles.calendarCell}>
                    <div className={styles.calendarDayNum}>
                      <span
                        className={
                          cell.iso === TODAY_ISO
                            ? styles.calendarToday
                            : undefined
                        }
                      >
                        {cell.day}
                      </span>
                    </div>
                    {cell.items.map((item) => {
                      const meta = analyzeDate(item.date);
                      const chipClass = item.completed
                        ? styles.calendarChipDone
                        : meta.isOverdue
                          ? styles.calendarChipOverdue
                          : meta.isNext3Days
                            ? styles.calendarChipUrgent
                            : "";
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`${styles.calendarChip} ${chipClass}`}
                          onClick={() => openEdit(item)}
                          title={`${item.title} — ${
                            students.find((s) => s.id === item.studentId)?.name
                          }`}
                        >
                          {item.title}
                        </button>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
            </div>
          </div>
        ) : filteredDeadlines.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={30} />
            <h3>{tr("No deadlines in this filter", "Нет дедлайнов в этом фильтре")}</h3>
            <p>{tr("All clear here, or try switching tabs.", "Здесь всё чисто или переключите вкладку.")}</p>
          </div>
        ) : (
          <div style={{ padding: "12px 22px" }}>
            <div className={styles.listStack}>
              {filteredDeadlines.map((item) => {
                const meta = analyzeDate(item.date, tr);
                const student = students.find((s) => s.id === item.studentId);
                const highlight3Days = !item.completed && meta.isNext3Days;

                return (
                  <div
                    className={`${styles.listRow} ${
                      highlight3Days ? styles.deadlineUrgentRow : ""
                    }`}
                    key={item.id}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 14 }}
                    >
                      <div
                        className={`${styles.deadlineDate} ${
                          !item.completed &&
                          (meta.isOverdue || meta.isNext3Days)
                            ? styles.deadlineDateUrgent
                            : ""
                        }`}
                      >
                        <strong>{meta.day}</strong>
                        <span>{meta.month}</span>
                      </div>

                      <div className={styles.personMeta}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <strong
                            style={{
                              textDecoration: item.completed
                                ? "line-through"
                                : "none",
                              color: item.completed ? "#94a3b8" : "#172b4d",
                            }}
                          >
                            {item.title}
                          </strong>
                          {highlight3Days && (
                            <span
                              className={`${styles.badge} ${styles.badgeWarning}`}
                            >
                              {tr("Due within 3 days", "Менее 3 дней")}
                            </span>
                          )}
                        </div>
                        <span>
                          {student ? (
                            <Link
                              href={`/admin/students/${student.id}`}
                              style={{ color: "#1769ea", textDecoration: "none", fontWeight: 600 }}
                            >
                              {student.name}
                            </Link>
                          ) : (
                            tr("Student", "Студент")
                          )}{" "}
                          · {item.category} · {tr("Due", "Срок")} {item.date}
                          {item.initialDate && item.initialDate !== item.date
                            ? tr(
                                ` (initial: ${item.initialDate}, ${item.rescheduleCount || 0}x rescheduled)`,
                                ` (исходно: ${item.initialDate}, переносов: ${item.rescheduleCount || 0})`,
                              )
                            : ""}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <StatusBadge
                        value={
                          item.completed
                            ? "Completed"
                            : meta.isOverdue
                              ? "Overdue"
                              : meta.isNext3Days
                                ? "Urgent"
                                : "In Progress"
                        }
                      />
                      <span style={{ fontSize: 12, color: "#64748b" }}>
                        {!item.completed && meta.label}
                      </span>

                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => toggleDeadlineComplete(item.id)}
                      >
                        {item.completed ? tr("Reopen", "Открыть") : tr("Complete", "Завершить")}
                      </button>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        title={tr("Reschedule with reason", "Перенести срок с причиной")}
                        onClick={() => {
                          setRescheduleTarget(item);
                          setRescheduleDate(item.date);
                          setRescheduleReason("");
                        }}
                      >
                        <CalendarPlus size={14} />
                      </button>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        title={tr("Edit deadline", "Редактировать дедлайн")}
                        onClick={() => openEdit(item)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        title={tr("Delete deadline", "Удалить дедлайн")}
                        onClick={() => setDeleteConfirm(item)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {(showCreateModal || editTarget) && (
        <Modal
          title={editTarget ? tr("Edit Deadline", "Редактировать дедлайн") : tr("Create & Assign Deadline", "Создать и назначить дедлайн")}
          subtitle={tr("Assign a due date to a student and set priority.", "Назначьте срок студенту и задайте приоритет.")}
          onClose={() => {
            setShowCreateModal(false);
            setEditTarget(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              if (editTarget) {
                updateDeadline(editTarget.id, form);
                setEditTarget(null);
              } else {
                addDeadline(form);
                setShowCreateModal(false);
              }
            }}
          >
            <div className={styles.formField}>
              <label>{tr("Deadline Title *", "Название дедлайна *")}</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder={tr("e.g. Early Action Application Cutoff", "напр. Дедлайн Early Action")}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Assign to Student", "Студент")}</label>
                <select
                  value={form.studentId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, studentId: e.target.value }))
                  }
                >
                  {students
                    .filter((s) => s.status === "Active")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  <option value="Essay Writing">{tr("Essay Writing", "Написание эссе")}</option>
                  <option value="Documents">{tr("Documents", "Документы")}</option>
                  <option value="Financial Aid">{tr("Financial Aid", "Финансовая помощь")}</option>
                  <option value="University Research">{tr("University Research", "Подбор вузов")}</option>
                  <option value="Onboarding">{tr("Onboarding", "Онбординг")}</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Due Date", "Срок сдачи")}</label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, date: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <select
                  value={form.urgent ? "urgent" : "standard"}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      urgent: e.target.value === "urgent",
                    }))
                  }
                >
                  <option value="urgent">{tr("Urgent", "Срочный")}</option>
                  <option value="standard">{tr("Standard", "Обычный")}</option>
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Notes", "Заметки")}</label>
              <textarea
                value={form.notes}
                onChange={(e) =>
                  setForm((p) => ({ ...p, notes: e.target.value }))
                }
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setShowCreateModal(false);
                  setEditTarget(null);
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {editTarget ? tr("Save deadline", "Сохранить дедлайн") : tr("Schedule deadline", "Назначить дедлайн")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {rescheduleTarget && (
        <Modal
          title={tr("Reschedule Deadline", "Перенести дедлайн")}
          subtitle={rescheduleTarget.title}
          onClose={() => setRescheduleTarget(null)}
          maxWidth={440}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!rescheduleDate) return;
              rescheduleDeadline(
                rescheduleTarget.id,
                rescheduleDate,
                rescheduleReason,
              );
              setRescheduleTarget(null);
            }}
          >
            <div className={styles.formField}>
              <label>{tr("New Date *", "Новая дата *")}</label>
              <input
                type="date"
                required
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Reason for Reschedule *", "Причина переноса *")}</label>
              <textarea
                required
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder={tr("Explain why this deadline was moved...", "Укажите причину переноса срока...")}
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setRescheduleTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {tr("Save New Deadline", "Сохранить новую дату")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteConfirm && (
        <ConfirmDialog
          title={tr("Delete Deadline?", "Удалить дедлайн?")}
          message={tr(
            `Remove "${deleteConfirm.title}" from the deadline calendar?`,
            `Удалить «${deleteConfirm.title}» из календаря дедлайнов?`,
          )}
          confirmLabel={tr("Delete", "Удалить")}
          danger
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={() => {
            deleteDeadline(deleteConfirm.id);
            setDeleteConfirm(null);
          }}
        />
      )}
    </div>
  );
}
