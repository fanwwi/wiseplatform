"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  UserCheck,
  Users,
  Clock3,
  Plus,
  Search,
  Eye,
  Pencil,
  UserPlus,
  Power,
  Mail,
  Phone,
  Globe2,
  Star,
  Trash2,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const emptyCuratorForm = {
  name: "",
  email: "",
  phone: "",
  specialization: "",
  region: "USA & Canada",
  capacity: 8,
  bio: "",
  status: "Active",
};

export default function AdminCuratorsPage() {
  const {
    curators,
    students,
    assignments,
    addCurator,
    updateCurator,
    deleteCurator,
    assignStudentsToCurator,
  } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [form, setForm] = useState(emptyCuratorForm);

  const filteredCurators = useMemo(() => {
    const q = search.trim().toLowerCase();
    return curators.filter((cur) => {
      const matchesStatus =
        statusFilter === "All" || cur.status === statusFilter;
      const matchesSearch =
        !q ||
        cur.name.toLowerCase().includes(q) ||
        cur.email.toLowerCase().includes(q) ||
        cur.specialization.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [curators, statusFilter, search]);

  const activeCuratorsCount = curators.filter(
    (c) => c.status === "Active",
  ).length;
  const totalAssignedStudents = students.filter(
    (s) => s.status === "Active" && s.curatorId,
  ).length;

  function getCuratorStats(curator) {
    const assigned = students.filter(
      (s) => s.curatorId === curator.id && s.status === "Active",
    );
    const pendingReviews = assignments.filter(
      (a) =>
        !a.archived &&
        a.curatorId === curator.id &&
        ["Submitted", "Under Review", "Revision Required"].includes(a.status),
    ).length;
    const overdueStudents = assigned.filter((s) =>
      assignments.some(
        (a) =>
          !a.archived &&
          a.status === "Overdue" &&
          a.assignedStudentIds?.includes(s.id),
      ),
    ).length;
    const workloadPct = Math.min(
      100,
      Math.round((assigned.length / (curator.capacity || 1)) * 100),
    );
    return { assigned, pendingReviews, overdueStudents, workloadPct };
  }

  function openAdd() {
    setForm(emptyCuratorForm);
    setShowAddModal(true);
  }

  function openEdit(curator) {
    setForm({
      name: curator.name,
      email: curator.email,
      phone: curator.phone || "",
      specialization: curator.specialization,
      region: curator.region,
      capacity: curator.capacity,
      bio: curator.bio || "",
      status: curator.status,
    });
    setEditTarget(curator);
  }

  function openAssignStudents(curator) {
    const currentIds = students
      .filter((s) => s.curatorId === curator.id && s.status === "Active")
      .map((s) => s.id);
    setSelectedStudentIds(currentIds);
    setAssignTarget(curator);
  }

  function toggleStudentCheck(id) {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTORSHIP TEAM", "КОМАНДА КУРАТОРОВ")}
          </div>
          <h1>{tr("Curators", "Кураторы")}</h1>
          <p>
            {tr(
              "Monitor curator workload, pending review queues, overdue students, and roster assignments.",
              "Отслеживайте нагрузку кураторов, очереди на проверку, просрочки студентов и распределение учеников.",
            )}
          </p>
        </div>

        <button type="button" className={styles.primaryButton} onClick={openAdd}>
          <Plus size={16} />
          {tr("Add curator", "Добавить куратора")}
        </button>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <UserCheck size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Curators", "Всего кураторов")}</span>
            <strong>{curators.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Curators", "Активные кураторы")}</span>
            <strong>{activeCuratorsCount}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Active Students", "Назначенных активных студентов")}</span>
            <strong>{totalAssignedStudents}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Active", "Inactive"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`${styles.filterPill} ${
                  statusFilter === tab ? styles.filterPillActive : ""
                }`}
                onClick={() => setStatusFilter(tab)}
              >
                {translateStatus(tab)}
              </button>
            ))}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder={tr("Search name, email, specialty...", "Поиск по имени, email, специализации...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredCurators.length === 0 ? (
          <div className={styles.emptyState}>
            <UserCheck size={30} />
            <h3>{tr("No curators match your filters", "Нет кураторов по фильтрам")}</h3>
            <p>{tr("Adjust your search query or status filter.", "Измените поисковый запрос или фильтр статуса.")}</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Name", "Имя")}</th>
                  <th>{tr("Email", "Email")}</th>
                  <th>{tr("Assigned Students", "Студентов")}</th>
                  <th>{tr("Workload", "Нагрузка")}</th>
                  <th>{tr("Pending Reviews", "На проверке")}</th>
                  <th>{tr("Overdue Students", "С просрочкой")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredCurators.map((curator) => {
                  const st = getCuratorStats(curator);
                  return (
                    <tr key={curator.id}>
                      <td>
                        <div className={styles.personCell}>
                          <div className={styles.avatarSm}>
                            {curator.initials}
                          </div>
                          <div className={styles.personMeta}>
                            <strong>{curator.name}</strong>
                            <span>{curator.specialization}</span>
                          </div>
                        </div>
                      </td>
                      <td>{curator.email}</td>
                      <td>
                        <strong>{st.assigned.length}</strong> /{" "}
                        {curator.capacity}
                      </td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{
                                width: `${st.workloadPct}%`,
                                background:
                                  st.workloadPct > 85 ? "#dc9227" : "#1769ea",
                              }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {st.workloadPct}%
                          </span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            st.pendingReviews > 0
                              ? styles.badgeBlue
                              : styles.badgeMuted
                          }`}
                        >
                          {st.pendingReviews}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            st.overdueStudents > 0
                              ? styles.badgeDanger
                              : styles.badgeSuccess
                          }`}
                        >
                          {st.overdueStudents}
                        </span>
                      </td>
                      <td>
                        <StatusBadge value={curator.status} />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={tr("View curator profile", "Просмотр профиля куратора")}
                            aria-label={tr(`View ${curator.name}`, `Просмотр ${curator.name}`)}
                            onClick={() => setViewTarget(curator)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={tr("Edit curator", "Редактировать куратора")}
                            aria-label={tr(`Edit ${curator.name}`, `Редактировать ${curator.name}`)}
                            onClick={() => openEdit(curator)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => openAssignStudents(curator)}
                          >
                            <UserPlus size={13} />
                            {tr("Assign", "Назначить")}
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${
                              curator.status === "Active"
                                ? styles.iconActionDanger
                                : ""
                            }`}
                            title={
                              curator.status === "Active"
                                ? tr("Deactivate curator", "Деактивировать куратора")
                                : tr("Reactivate curator", "Активировать куратора")
                            }
                            aria-label={tr(`Toggle ${curator.name}`, `Переключить ${curator.name}`)}
                            onClick={() => setConfirmDeactivate(curator)}
                          >
                            <Power size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                            title={tr("Delete curator account", "Удалить аккаунт куратора")}
                            aria-label={tr(`Delete ${curator.name}`, `Удалить ${curator.name}`)}
                            onClick={() => setConfirmDelete(curator)}
                          >
                            <Trash2 size={14} />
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

      {/* Add / Edit Curator Modal */}
      {(showAddModal || editTarget) && (
        <Modal
          title={
            editTarget
              ? tr(`Edit Curator — ${editTarget.name}`, `Редактировать куратора — ${editTarget.name}`)
              : tr("Add Curator", "Добавить куратора")
          }
          subtitle={tr(
            "Manage mentor profile, specialization, and capacity.",
            "Настройка профиля ментора, специализации и лимита студентов.",
          )}
          onClose={() => {
            setShowAddModal(false);
            setEditTarget(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.name.trim() || !form.email.trim()) return;
              if (editTarget) {
                updateCurator(editTarget.id, form);
                setEditTarget(null);
              } else {
                addCurator(form);
                setShowAddModal(false);
              }
            }}
          >
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Full Name *", "Полное имя *")}</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder={tr("e.g. Laura White", "напр. Лаура Уайт")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Email *", "Email *")}</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="curator@wise.edu"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={form.phone}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Capacity (Max Students)", "Лимит студентов")}</label>
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={form.capacity}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, capacity: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Specialization", "Специализация")}</label>
                <input
                  value={form.specialization}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, specialization: e.target.value }))
                  }
                  placeholder={tr("e.g. US Liberal Arts & STEM", "напр. US Liberal Arts & STEM")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Region", "Целевой регион")}</label>
                <input
                  value={form.region}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, region: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Bio", "О кураторе")}</label>
              <textarea
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                placeholder={tr(
                  "Admissions experience and mentorship focus...",
                  "Опыт в поступлении и специализация менторства...",
                )}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setShowAddModal(false);
                  setEditTarget(null);
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {editTarget
                  ? tr("Save changes", "Сохранить изменения")
                  : tr("Add curator", "Добавить куратора")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* View Curator Profile Modal */}
      {viewTarget && (
        <Modal
          title={viewTarget.name}
          subtitle={`${viewTarget.specialization} · ${viewTarget.region}`}
          onClose={() => setViewTarget(null)}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 14,
                fontSize: 13,
                color: "#475569",
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Mail size={14} color="#1769ea" /> {viewTarget.email}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Phone size={14} color="#1769ea" /> {viewTarget.phone || "—"}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Globe2 size={14} color="#1769ea" /> {viewTarget.region}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Star size={14} color="#e59a24" /> {viewTarget.rating} {tr("rating", "рейтинг")}
              </span>
            </div>

            <p
              style={{
                margin: 0,
                padding: 12,
                borderRadius: 10,
                background: "#f8fafd",
                border: "1px solid #e8edf5",
                fontSize: 13,
                color: "#334155",
                lineHeight: 1.55,
              }}
            >
              {viewTarget.bio || tr("No curator biography added yet.", "Описание куратора пока не добавлено.")}
            </p>

            <div>
              <strong
                style={{ display: "block", fontSize: 13, marginBottom: 8 }}
              >
                {tr("Assigned Active Students", "Назначенные активные студенты")} (
                {getCuratorStats(viewTarget).assigned.length})
              </strong>
              <div className={styles.listStack}>
                {getCuratorStats(viewTarget).assigned.length === 0 ? (
                  <span style={{ fontSize: 12.5, color: "#7d8ba0" }}>
                    {tr("No active students currently assigned.", "Активные студенты пока не назначены.")}
                  </span>
                ) : (
                  getCuratorStats(viewTarget).assigned.map((stu) => (
                    <div className={styles.listRow} key={stu.id}>
                      <Link
                        href={`/admin/students/${stu.id}`}
                        className={styles.viewAll}
                      >
                        {stu.name} ({stu.major})
                      </Link>
                      <span style={{ fontSize: 12, color: "#64748b" }}>
                        {stu.progress}% {tr("progress", "прогресс")}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Assign Students Modal */}
      {assignTarget && (
        <Modal
          title={tr(`Assign Students — ${assignTarget.name}`, `Назначить студентов — ${assignTarget.name}`)}
          subtitle={tr(
            "Select active students managed by this curator.",
            "Выберите активных студентов для закрепления за этим куратором.",
          )}
          onClose={() => setAssignTarget(null)}
        >
          <div className={styles.checkListBox}>
            {students
              .filter((s) => s.status === "Active")
              .map((stu) => {
                const checked = selectedStudentIds.includes(stu.id);
                const otherCurator =
                  stu.curatorId && stu.curatorId !== assignTarget.id
                    ? curators.find((c) => c.id === stu.curatorId)?.name
                    : null;
                return (
                  <label className={styles.checkListItem} key={stu.id}>
                    <span
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudentCheck(stu.id)}
                      />
                      <strong>{stu.name}</strong>
                      <span style={{ color: "#7d8ba0", fontSize: 12 }}>
                        ({stu.major})
                      </span>
                    </span>
                    {otherCurator && (
                      <span className={`${styles.badge} ${styles.badgeMuted}`}>
                        {tr("Curator:", "Куратор:")} {otherCurator}
                      </span>
                    )}
                  </label>
                );
              })}
          </div>

          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setAssignTarget(null)}
            >
              {tr("Cancel", "Отмена")}
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                assignStudentsToCurator(assignTarget.id, selectedStudentIds);
                setAssignTarget(null);
              }}
            >
              {tr(`Save roster (${selectedStudentIds.length})`, `Сохранить список (${selectedStudentIds.length})`)}
            </button>
          </div>
        </Modal>
      )}

      {/* Deactivate / Reactivate Confirmation */}
      {confirmDeactivate && (
        <ConfirmDialog
          title={
            confirmDeactivate.status === "Active"
              ? tr("Deactivate Curator?", "Деактивировать куратора?")
              : tr("Reactivate Curator?", "Активировать куратора?")
          }
          message={
            confirmDeactivate.status === "Active"
              ? tr(
                  `Deactivating ${confirmDeactivate.name} marks them Inactive so no new students are routed to them.`,
                  `Деактивация ${confirmDeactivate.name} переведёт профиль в статус Неактивен — новые студенты не будут назначаться.`,
                )
              : tr(
                  `Reactivating ${confirmDeactivate.name} restores their Active mentorship status.`,
                  `Активация ${confirmDeactivate.name} вернёт статус Активен для кураторства.`,
                )
          }
          confirmLabel={
            confirmDeactivate.status === "Active"
              ? tr("Deactivate", "Деактивировать")
              : tr("Reactivate", "Активировать")
          }
          danger={confirmDeactivate.status === "Active"}
          onCancel={() => setConfirmDeactivate(null)}
          onConfirm={() => {
            updateCurator(confirmDeactivate.id, {
              status:
                confirmDeactivate.status === "Active" ? "Inactive" : "Active",
            });
            setConfirmDeactivate(null);
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={tr("Delete Curator Account?", "Удалить аккаунт куратора?")}
          message={tr(
            `Permanently delete ${confirmDelete.name}? Their assigned students will become unassigned until reassigned by Admin.`,
            `Удалить ${confirmDelete.name} навсегда? Назначенные студенты останутся без куратора до нового назначения Администратором.`,
          )}
          confirmLabel={tr("Delete Curator", "Удалить куратора")}
          danger
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            deleteCurator(confirmDelete.id);
            setConfirmDelete(null);
          }}
        />
      )}
    </div>
  );
}
