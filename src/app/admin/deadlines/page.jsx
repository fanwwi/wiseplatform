"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  AlertCircle,
  CheckCircle2,
  Clock3,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

function analyzeDate(dateStr) {
  const date = new Date(`${dateStr}T12:00:00`);
  const today = new Date("2026-12-01T12:00:00");
  const diffDays = Math.ceil((date - today) / (1000 * 60 * 60 * 24));
  return {
    day: String(date.getDate()).padStart(2, "0"),
    month: date.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
    diffDays,
    isOverdue: diffDays < 0,
    label:
      diffDays < 0
        ? `${Math.abs(diffDays)} days overdue`
        : diffDays === 0
          ? "Due today"
          : `${diffDays} days left`,
  };
}

export default function AdminDeadlinesPage() {
  const {
    deadlines,
    students,
    addDeadline,
    toggleDeadlineComplete,
    deleteDeadline,
  } = useAdmin();

  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState({
    title: "",
    studentId: students[0]?.id || "",
    category: "Essay Writing",
    date: "2026-12-10",
    urgent: true,
  });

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
            : filter === "Urgent"
              ? !item.completed && (item.urgent || meta.isOverdue)
              : filter === "Overdue"
                ? !item.completed && meta.isOverdue
                : filter === "Completed"
                  ? item.completed
                  : !item.completed;
        const matchesSearch =
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          studentName.toLowerCase().includes(q);
        return matchesFilter && matchesSearch;
      });
  }, [deadlines, students, filter, search]);

  const activeCount = deadlines.filter((d) => !d.completed).length;
  const overdueCount = deadlines.filter(
    (d) => !d.completed && analyzeDate(d.date).isOverdue,
  ).length;
  const completedCount = deadlines.filter((d) => d.completed).length;

  function handleAdd(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    addDeadline(form);
    setForm((prev) => ({ ...prev, title: "" }));
    setShowAddModal(false);
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            TIMELINE CONTROL
          </div>
          <h1>Deadlines</h1>
          <p>
            Monitor urgent submission dates, university cutoffs, and overdue
            student tasks.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => setShowAddModal(true)}
        >
          <Plus size={16} />
          Add deadline
        </button>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <CalendarClock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Active Deadlines</span>
            <strong>{activeCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Overdue</span>
            <strong>{overdueCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Completed</span>
            <strong>{completedCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Upcoming", "Urgent", "Overdue", "Completed"].map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.filterPill} ${
                    filter === tab ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setFilter(tab)}
                >
                  {tab}
                </button>
              ),
            )}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder="Search deadline or student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredDeadlines.length === 0 ? (
          <div className={styles.emptyState}>
            <Clock3 size={30} />
            <h3>No deadlines in this view</h3>
            <p>All milestones are clear or try changing filters.</p>
          </div>
        ) : (
          <div style={{ padding: "8px 22px" }}>
            <div className={styles.listStack}>
              {filteredDeadlines.map((item) => {
                const meta = analyzeDate(item.date);
                const student = students.find((s) => s.id === item.studentId);
                return (
                  <div className={styles.listRow} key={item.id}>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 14 }}
                    >
                      <div
                        className={`${styles.deadlineDate} ${
                          !item.completed && (item.urgent || meta.isOverdue)
                            ? styles.deadlineDateUrgent
                            : ""
                        }`}
                      >
                        <strong>{meta.day}</strong>
                        <span>{meta.month}</span>
                      </div>

                      <div className={styles.personMeta}>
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
                        <span>
                          {student?.name || "Student"} · {item.category} ·{" "}
                          {item.date}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        className={`${styles.badge} ${
                          item.completed
                            ? styles.badgeSuccess
                            : meta.isOverdue
                              ? styles.badgeDanger
                              : item.urgent
                                ? styles.badgeWarning
                                : styles.badgeBlue
                        }`}
                      >
                        {item.completed ? "Completed" : meta.label}
                      </span>

                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => toggleDeadlineComplete(item.id)}
                      >
                        {item.completed ? "Reopen" : "Mark done"}
                      </button>

                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        aria-label={`Delete ${item.title}`}
                        onClick={() => deleteDeadline(item.id)}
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

      {showAddModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleAdd}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Schedule Deadline</h2>
                <p>Add a key milestone date for a student.</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowAddModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Deadline Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="e.g. Early Decision Application Cutoff"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Student</label>
                <select
                  value={form.studentId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, studentId: e.target.value }))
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
                <label>Category</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                >
                  <option value="Essay Writing">Essay Writing</option>
                  <option value="Documents">Documents</option>
                  <option value="Financial Aid">Financial Aid</option>
                  <option value="Research">Research</option>
                  <option value="Onboarding">Onboarding</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Due Date</label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, date: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Priority Flag</label>
                <select
                  value={form.urgent ? "urgent" : "normal"}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      urgent: e.target.value === "urgent",
                    }))
                  }
                >
                  <option value="urgent">Urgent</option>
                  <option value="normal">Standard</option>
                </select>
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAddModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={16} />
                Add deadline
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
