"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Users,
  CheckCircle2,
  Archive,
  ShieldAlert,
  Search,
  Plus,
  Eye,
  UserCheck,
  RotateCcw,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const emptyStudentForm = {
  name: "",
  email: "",
  phone: "",
  country: "Kyrgyzstan",
  targetCountry: "United States",
  major: "",
  cycle: "Fall 2027",
  group: "US STEM Honors",
  curatorId: "",
  progress: 15,
};

export default function AdminStudentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminStudentsContent />
    </Suspense>
  );
}

function AdminStudentsContent() {
  const searchParams = useSearchParams();
  const statusParam = searchParams.get("status");
  const curatorParam = searchParams.get("curator");
  const {
    students,
    curators,
    settings,
    metrics,
    addStudent,
    assignCuratorToStudent,
    toggleStudentStatus,
  } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const [statusFilter, setStatusFilter] = useState(
    statusParam === "Active" || statusParam === "Archived"
      ? statusParam
      : "All",
  );
  const [curatorFilter, setCuratorFilter] = useState(
    curatorParam === "unassigned" ? "unassigned" : "all",
  );
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(emptyStudentForm);
  const [assignModalStudent, setAssignModalStudent] = useState(null);
  const [selectedCuratorId, setSelectedCuratorId] = useState("");
  const [archiveConfirm, setArchiveConfirm] = useState(null);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((student) => {
      const matchesStatus =
        statusFilter === "All" || student.status === statusFilter;
      const matchesCurator =
        curatorFilter === "all"
          ? true
          : curatorFilter === "unassigned"
            ? !student.curatorId
            : student.curatorId === curatorFilter;
      const matchesSearch =
        !q ||
        student.name.toLowerCase().includes(q) ||
        student.email.toLowerCase().includes(q) ||
        student.major.toLowerCase().includes(q) ||
        student.targetCountry.toLowerCase().includes(q);

      return matchesStatus && matchesCurator && matchesSearch;
    });
  }, [students, statusFilter, curatorFilter, search]);

  function handleAddSubmit(e) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    addStudent(form);
    setForm(emptyStudentForm);
    setShowAddModal(false);
  }

  function handleAssignSubmit(e) {
    e.preventDefault();
    if (!assignModalStudent) return;
    assignCuratorToStudent(assignModalStudent.id, selectedCuratorId);
    setAssignModalStudent(null);
  }

  const getCuratorName = (curatorId) =>
    curators.find((c) => c.id === curatorId)?.name || null;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("STUDENT DIRECTORY", "КАТАЛОГ СТУДЕНТОВ")}
          </div>
          <h1>{tr("Students", "Студенты")}</h1>
          <p>
            {tr(
              "Manage enrolled applicants, open 360° student profiles, assign curators, and track progress.",
              "Управляйте поступающими, открывайте полные 360° профили, назначайте кураторов и отслеживайте прогресс.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={16} />
            {tr("Add student", "Добавить студента")}
          </button>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Students", "Всего студентов")}</span>
            <strong>{metrics.totalStudents}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Students", "Активные студенты")}</span>
            <strong>{metrics.activeStudentsCount}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.neutral}`}>
            <Archive size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Archived Students", "В архиве")}</span>
            <strong>{metrics.archivedStudentsCount}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <ShieldAlert size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Without Curator", "Без куратора")}</span>
            <strong>{metrics.studentsWithoutCuratorCount}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Active", "Archived"].map((tab) => {
              const count =
                tab === "All"
                  ? students.length
                  : students.filter((s) => s.status === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.filterPill} ${
                    statusFilter === tab ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setStatusFilter(tab)}
                >
                  {translateStatus(tab)}
                  <span className={styles.filterCount}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.controlsRight}>
            <select
              aria-label={tr("Filter by curator", "Фильтр по куратору")}
              className={styles.selectInput}
              value={curatorFilter}
              onChange={(e) => setCuratorFilter(e.target.value)}
            >
              <option value="all">{tr("All curators", "Все кураторы")}</option>
              <option value="unassigned">{tr("Without curator", "Без куратора")}</option>
              {curators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search student, major...", "Поиск студента, специальности...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("No students match your filters", "Нет студентов по выбранным фильтрам")}</h3>
            <p>{tr("Try clearing the search query or switching status filters.", "Попробуйте очистить поиск или переключить фильтр статуса.")}</p>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => {
                setStatusFilter("All");
                setCuratorFilter("all");
                setSearch("");
              }}
            >
              {tr("Reset filters", "Сбросить фильтры")}
            </button>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Academic & Target", "Обучение и цель")}</th>
                  <th>{tr("Curator", "Куратор")}</th>
                  <th>{tr("Progress", "Прогресс")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => {
                  const curatorName = getCuratorName(student.curatorId);
                  return (
                    <tr key={student.id}>
                      <td>
                        <Link
                          href={`/admin/students/${student.id}`}
                          className={styles.personCell}
                          style={{ textDecoration: "none" }}
                        >
                          <div className={styles.avatarSm}>
                            {student.initials}
                          </div>
                          <div className={styles.personMeta}>
                            <strong>{student.name}</strong>
                            <span>{student.email}</span>
                          </div>
                        </Link>
                      </td>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{student.major}</strong>
                          <span>
                            {student.targetCountry} · {student.cycle}
                          </span>
                        </div>
                      </td>
                      <td>
                        {curatorName ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAssignModalStudent(student);
                              setSelectedCuratorId(student.curatorId || "");
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              fontWeight: 600,
                              color: "#172b4d",
                              background: "transparent",
                              border: 0,
                              cursor: "pointer",
                            }}
                          >
                            <UserCheck size={14} color="#1769ea" />
                            {curatorName}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setAssignModalStudent(student);
                              setSelectedCuratorId(curators[0]?.id || "");
                            }}
                          >
                            {tr("Assign curator", "Назначить куратора")}
                          </button>
                        )}
                      </td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{ width: `${student.progress}%` }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {student.progress}%
                          </span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge value={student.status} />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <Link
                            href={`/admin/students/${student.id}`}
                            className={styles.smallButton}
                          >
                            <Eye size={13} />
                            {tr("Profile", "Профиль")}
                          </Link>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={
                              student.status === "Active"
                                ? tr("Archive student", "Архивировать студента")
                                : tr("Restore student", "Восстановить студента")
                            }
                            aria-label={
                              student.status === "Active"
                                ? tr(`Archive ${student.name}`, `Архивировать ${student.name}`)
                                : tr(`Restore ${student.name}`, `Восстановить ${student.name}`)
                            }
                            onClick={() => setArchiveConfirm(student)}
                          >
                            {student.status === "Active" ? (
                              <Archive size={15} />
                            ) : (
                              <RotateCcw size={15} />
                            )}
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

      {showAddModal && (
        <Modal
          title={tr("Add New Student", "Добавить студента")}
          subtitle={tr(
            "Create a student profile and enroll in an admissions cycle.",
            "Создайте профиль студента и зачислите в цикл поступления.",
          )}
          onClose={() => setShowAddModal(false)}
        >
          <form onSubmit={handleAddSubmit}>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Full Name *", "Полное имя *")}</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder={tr("e.g. Timur Bekov", "напр. Тимур Беков")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Email *", "Email *")}</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="student@wise.edu"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Intended Major", "Целевая специальность")}</label>
                <input
                  value={form.major}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, major: e.target.value }))
                  }
                  placeholder={tr("e.g. Computer Science", "напр. Computer Science")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Country", "Целевая страна")}</label>
                <select
                  value={form.targetCountry}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      targetCountry: e.target.value,
                    }))
                  }
                >
                  <option value="United States">{tr("United States", "США")}</option>
                  <option value="United Kingdom">{tr("United Kingdom", "Великобритания")}</option>
                  <option value="Canada">{tr("Canada", "Канада")}</option>
                  <option value="Singapore">{tr("Singapore", "Сингапур")}</option>
                  <option value="Germany">{tr("Germany", "Германия")}</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Admissions Cycle", "Цикл поступления")}</label>
                <select
                  value={form.cycle}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, cycle: e.target.value }))
                  }
                >
                  {settings.cycles.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Group", "Группа")}</label>
                <select
                  value={form.group}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, group: e.target.value }))
                  }
                >
                  {settings.groups.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Assign Curator", "Назначить куратора")}</label>
              <select
                value={form.curatorId}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, curatorId: e.target.value }))
                }
              >
                <option value="">{tr("Leave unassigned", "Оставить без куратора")}</option>
                {curators
                  .filter((c) => c.status === "Active")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAddModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={16} />
                {tr("Create student", "Создать студента")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {assignModalStudent && (
        <Modal
          title={tr("Assign Curator", "Назначить куратора")}
          subtitle={tr(
            `Choose a curator for ${assignModalStudent.name}`,
            `Выберите куратора для ${assignModalStudent.name}`,
          )}
          onClose={() => setAssignModalStudent(null)}
          maxWidth={440}
        >
          <form onSubmit={handleAssignSubmit}>
            <div className={styles.formField}>
              <label>{tr("Curator", "Куратор")}</label>
              <select
                value={selectedCuratorId}
                onChange={(e) => setSelectedCuratorId(e.target.value)}
              >
                <option value="">{tr("Unassigned", "Без куратора")}</option>
                {curators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({translateStatus(c.status)})
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setAssignModalStudent(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {tr("Save assignment", "Сохранить назначение")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {archiveConfirm && (
        <ConfirmDialog
          title={
            archiveConfirm.status === "Active"
              ? tr("Archive Student?", "Архивировать студента?")
              : tr("Restore Student?", "Восстановить студента?")
          }
          message={
            archiveConfirm.status === "Active"
              ? tr(
                  `Archiving ${archiveConfirm.name} will move their profile out of active cohorts while preserving all records.`,
                  `Архивация ${archiveConfirm.name} уберёт профиль из активных когорт с сохранением всех записей.`,
                )
              : tr(
                  `Restoring ${archiveConfirm.name} will return them to active cohorts.`,
                  `Восстановление ${archiveConfirm.name} вернёт профиль в активные когорты.`,
                )
          }
          confirmLabel={
            archiveConfirm.status === "Active"
              ? tr("Archive", "Архивировать")
              : tr("Restore", "Восстановить")
          }
          danger={archiveConfirm.status === "Active"}
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={() => {
            toggleStudentStatus(archiveConfirm.id);
            setArchiveConfirm(null);
          }}
        />
      )}
    </div>
  );
}
