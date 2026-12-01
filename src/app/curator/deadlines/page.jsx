"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, Plus, Search, CalendarPlus } from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { computeDaysLate, useAdmin } from "../../admin/context/AdminContext";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

export default function CuratorDeadlinesPage() {
  const {
    currentCurator,
    students,
    deadlines,
    addDeadline,
    rescheduleDeadline,
    toggleDeadlineComplete,
  } = useAdmin();
  const { tr } = useLanguage();

  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleReason, setRescheduleReason] = useState("");

  const [form, setForm] = useState({
    title: "",
    studentId: "",
    category: "Essay Writing",
    date: "2026-12-15",
    urgent: true,
    notes: "",
  });

  const myStudents = useMemo(
    () =>
      students.filter(
        (s) => s.curatorId === currentCurator?.id && s.status === "Active",
      ),
    [students, currentCurator],
  );
  const myStudentIds = useMemo(
    () => new Set(myStudents.map((s) => s.id)),
    [myStudents],
  );

  const myDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => myStudentIds.has(d.studentId))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [deadlines, myStudentIds],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myDeadlines.filter((d) => {
      const daysLate = computeDaysLate(d.date, "");
      const stuName = myStudents.find((s) => s.id === d.studentId)?.name || "";
      const matchesFilter =
        filter === "All"
          ? true
          : filter === "Upcoming"
            ? !d.completed && daysLate === 0
            : filter === "Overdue"
              ? !d.completed && daysLate > 0
              : d.completed;
      const matchesSearch =
        !q ||
        d.title.toLowerCase().includes(q) ||
        stuName.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [myDeadlines, myStudents, filter, search]);

  if (!currentCurator) return null;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("TIMELINE & COMPLIANCE", "СРОКИ И ИСПОЛНИТЕЛЬНОСТЬ")}
          </div>
          <h1>{tr("My Students' Deadlines", "Дедлайны моих студентов")}</h1>
          <p>
            {tr(
              "Schedule, reschedule with documented reasons, and track completion for your assigned students.",
              "Планируйте, переносите с указанием причины и контролируйте выполнение сроков ваших студентов.",
            )}
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          disabled={myStudents.length === 0}
          onClick={() => {
            setForm({
              title: "",
              studentId: myStudents[0]?.id || "",
              category: "Essay Writing",
              date: "2026-12-15",
              urgent: true,
              notes: "",
            });
            setShowCreate(true);
          }}
        >
          <Plus size={16} />
          {tr("Add Deadline", "Добавить дедлайн")}
        </button>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              { id: "All", label: tr("All", "Все") },
              { id: "Upcoming", label: tr("Upcoming", "Предстоящие") },
              { id: "Overdue", label: tr("Overdue", "Просроченные") },
              { id: "Completed", label: tr("Completed", "Завершённые") },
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

        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <CalendarClock size={28} />
            <h3>{tr("No deadlines found", "Дедлайны не найдены")}</h3>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Deadline", "Дедлайн")}</th>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Initial Date", "Исходная дата")}</th>
                  <th>{tr("Current Date", "Текущая дата")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((d) => {
                  const stu = myStudents.find((s) => s.id === d.studentId);
                  const late = !d.completed && computeDaysLate(d.date, "") > 0;
                  return (
                    <tr key={d.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{d.title}</strong>
                          <span>
                            {d.category}
                            {d.rescheduleCount > 0
                              ? tr(` · ${d.rescheduleCount}x rescheduled`, ` · переносов: ${d.rescheduleCount}`)
                              : ""}
                          </span>
                        </div>
                      </td>
                      <td>
                        {stu ? (
                          <Link
                            href={`/curator/students/${stu.id}`}
                            className={styles.viewAll}
                          >
                            {stu.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{d.initialDate || d.date}</td>
                      <td>
                        <strong>{d.date}</strong>
                      </td>
                      <td>
                        <StatusBadge
                          value={
                            d.completed
                              ? "Completed"
                              : late
                                ? "Overdue"
                                : d.urgent
                                  ? "Urgent"
                                  : "In Progress"
                          }
                        />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setRescheduleTarget(d);
                              setRescheduleDate(d.date);
                              setRescheduleReason("");
                            }}
                          >
                            <CalendarPlus size={13} />
                            {tr("Reschedule", "Перенести")}
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => toggleDeadlineComplete(d.id)}
                          >
                            {d.completed ? tr("Reopen", "Открыть") : tr("Complete", "Завершить")}
                          </button>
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

      {showCreate && (
        <Modal
          title={tr("Schedule Student Deadline", "Назначить дедлайн студенту")}
          onClose={() => setShowCreate(false)}
          maxWidth={480}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              addDeadline(form);
              setShowCreate(false);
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
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Assigned Student", "Студент")}</label>
                <select
                  value={form.studentId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, studentId: e.target.value }))
                  }
                >
                  {myStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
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
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowCreate(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {tr("Schedule", "Назначить")}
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
                currentCurator.name,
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
              <label>{tr("Reason *", "Причина переноса *")}</label>
              <textarea
                required
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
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
                {tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
