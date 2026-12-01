"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Target, CheckCircle2, Clock3, Plus, Search, Pencil } from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const stages = [
  "Discovery",
  "Profile Building",
  "Testing",
  "Shortlisting",
  "Essays & Docs",
  "Submission",
];

const goalStatuses = [
  "Not Started",
  "In Progress",
  "Ready for Review",
  "Completed",
  "On Hold",
];

export default function CuratorGoalsPage() {
  const {
    currentCurator,
    students,
    goals,
    addGoal,
    updateGoal,
    confirmGoalCompletion,
  } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    studentId: "",
    stage: "Essays & Docs",
    priority: "High",
    weight: 20,
    targetDate: "2026-12-20",
    status: "In Progress",
    completionCriteria: "",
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

  const myGoals = useMemo(
    () => goals.filter((g) => myStudentIds.has(g.studentId)),
    [goals, myStudentIds],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myGoals.filter((g) => {
      const stuName = myStudents.find((s) => s.id === g.studentId)?.name || "";
      const matchesStatus = statusFilter === "All" || g.status === statusFilter;
      const matchesSearch =
        !q ||
        g.title.toLowerCase().includes(q) ||
        stuName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [myGoals, myStudents, statusFilter, search]);

  if (!currentCurator) return null;

  function openCreate() {
    setEditingGoal(null);
    setForm({
      title: "",
      description: "",
      studentId: myStudents[0]?.id || "",
      stage: "Essays & Docs",
      priority: "High",
      weight: 20,
      targetDate: "2026-12-20",
      status: "In Progress",
      completionCriteria: "",
    });
    setShowModal(true);
  }

  function openEdit(g) {
    setEditingGoal(g);
    setForm({
      title: g.title,
      description: g.description || "",
      studentId: g.studentId,
      stage: g.stage,
      priority: g.priority,
      weight: g.weight ?? 20,
      targetDate: g.targetDate,
      status: g.status,
      completionCriteria: g.completionCriteria || "",
    });
    setShowModal(true);
  }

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
              "Manage weighted goals and confirm completions for your assigned students.",
              "Управляйте взвешенными целями и подтверждайте их выполнение для ваших студентов.",
            )}
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={openCreate}
          disabled={myStudents.length === 0}
        >
          <Plus size={16} />
          {tr("Create Goal", "Создать цель")}
        </button>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Target size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("My Students' Goals", "Цели моих студентов")}</span>
            <strong>{myGoals.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Ready for Review", "На проверке")}</span>
            <strong>
              {myGoals.filter((g) => g.status === "Ready for Review").length}
            </strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Confirmed Completed", "Подтверждено")}</span>
            <strong>
              {myGoals.filter((g) => g.status === "Completed").length}
            </strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", ...goalStatuses].map((st) => (
              <button
                key={st}
                type="button"
                className={`${styles.filterPill} ${
                  statusFilter === st ? styles.filterPillActive : ""
                }`}
                onClick={() => setStatusFilter(st)}
              >
                {translateStatus(st)}
              </button>
            ))}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder={tr("Search goal or student...", "Поиск цели или студента...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Target size={28} />
            <h3>{tr("No goals found", "Цели не найдены")}</h3>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Goal Title", "Название цели")}</th>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Stage", "Этап")}</th>
                  <th>{tr("Weight", "Вес")}</th>
                  <th>{tr("Target Date", "Срок")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((g) => {
                  const stu = myStudents.find((s) => s.id === g.studentId);
                  return (
                    <tr key={g.id}>
                      <td>
                        <strong>{g.title}</strong>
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
                      <td>{translateStatus(g.stage)}</td>
                      <td>{g.weight ?? 20}%</td>
                      <td>{g.targetDate}</td>
                      <td>
                        <StatusBadge value={g.status} />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          {g.status !== "Completed" && (
                            <button
                              type="button"
                              className={styles.smallButton}
                              style={{ color: "#199565", borderColor: "#bfe8d4" }}
                              onClick={() =>
                                confirmGoalCompletion(g.id, currentCurator.name)
                              }
                            >
                              <CheckCircle2 size={13} />
                              {tr("Confirm", "Подтвердить")}
                            </button>
                          )}
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            onClick={() => openEdit(g)}
                            title={tr("Edit goal", "Редактировать цель")}
                          >
                            <Pencil size={14} />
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

      {showModal && (
        <Modal
          title={editingGoal ? tr("Edit Student Goal", "Редактировать цель студента") : tr("Create Student Goal", "Создать цель студента")}
          onClose={() => setShowModal(false)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              if (editingGoal) {
                updateGoal(
                  editingGoal.id,
                  { ...form, weight: Number(form.weight) },
                  currentCurator.name,
                );
              } else {
                addGoal(
                  {
                    ...form,
                    weight: Number(form.weight),
                    curatorId: currentCurator.id,
                  },
                  currentCurator.name,
                );
              }
              setShowModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>{tr("Goal Title *", "Название цели *")}</label>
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
                <label>{tr("Stage", "Этап")}</label>
                <select
                  value={form.stage}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, stage: e.target.value }))
                  }
                >
                  {stages.map((st) => (
                    <option key={st} value={st}>
                      {translateStatus(st)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Weight (%)", "Вес (%)")}</label>
                <input
                  type="number"
                  min="5"
                  max="100"
                  value={form.weight}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, weight: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Date", "Целевая дата")}</label>
                <input
                  type="date"
                  value={form.targetDate}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, targetDate: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Completion Criteria", "Критерии выполнения")}</label>
              <input
                value={form.completionCriteria}
                onChange={(e) =>
                  setForm((p) => ({ ...p, completionCriteria: e.target.value }))
                }
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {editingGoal ? tr("Save Changes", "Сохранить изменения") : tr("Create Goal", "Создать цель")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
