"use client";

import { useCallback, useEffect, useState } from "react";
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
  Archive,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import { mapUiStatusToCuratorEnum } from "../../../lib/apiMappers";

const PAGE_LIMIT = 15;

const emptyCuratorForm = {
  fullName: "",
  email: "",
  password: "",
  phone: "",
  specialization: "",
  region: "USA & Canada",
  capacity: 8,
  bio: "",
  status: "ACTIVE",
};

export default function AdminCuratorsPage() {
  const { tr, translateStatus } = useLanguage();

  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState("desc");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [curators, setCurators] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [counts, setCounts] = useState({ total: 0, active: 0, assignedActive: 0 });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [countsTick, setCountsTick] = useState(0);

  // Add / Edit modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState(emptyCuratorForm);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  // View profile + workload modal
  const [viewTarget, setViewTarget] = useState(null);
  const [viewDetail, setViewDetail] = useState(null);
  const [viewWorkload, setViewWorkload] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);

  // Assign students modal
  const [assignTarget, setAssignTarget] = useState(null);
  const [activeStudents, setActiveStudents] = useState([]);
  const [assignLoading, setAssignLoading] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [assignmentRole, setAssignmentRole] = useState("PRIMARY");
  const [assignReason, setAssignReason] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Status toggle & Archive confirmations
  const [confirmStatusToggle, setConfirmStatusToggle] = useState(null);
  const [confirmArchive, setConfirmArchive] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 6500);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    let active = true;
    async function fetchCounts() {
      try {
        const [allRes, activeRes] = await Promise.all([
          curatorsApi.list({ page: 1, limit: 100, includeArchived: true }),
          curatorsApi.list({ page: 1, limit: 1, status: "ACTIVE" }),
        ]);
        if (!active) return;
        const assignedPrimarySum = (allRes.data || [])
          .filter((c) => !c.isArchived)
          .reduce((sum, c) => sum + (c.workload?.activePrimaryCount || 0), 0);
        setCounts({
          total: allRes.meta.total,
          active: activeRes.meta.total,
          assignedActive: assignedPrimarySum,
        });
      } catch {
        // Keep prior summary values on transient error
      }
    }
    void fetchCounts();
    return () => {
      active = false;
    };
  }, [countsTick]);

  useEffect(() => {
    let active = true;
    async function fetchCurators() {
      try {
        const includeArchived = statusFilter === "All" || statusFilter === "Archived";
        const statusEnum =
          statusFilter === "Archived"
            ? undefined
            : mapUiStatusToCuratorEnum(statusFilter);
        const res = await curatorsApi.list({
          page,
          limit: PAGE_LIMIT,
          includeArchived,
          status: statusEnum,
          search: debouncedSearch || undefined,
          sortBy,
          sortOrder,
        });
        if (!active) return;
        const list =
          statusFilter === "Archived"
            ? res.data.filter((c) => c.isArchived)
            : res.data;
        setCurators(list);
        setMeta(res.meta);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load curators.", "Не удалось загрузить кураторов."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchCurators();
    return () => {
      active = false;
    };
  }, [page, statusFilter, debouncedSearch, sortBy, sortOrder, reloadTick, tr]);

  const loadCurators = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  function refreshAll() {
    setLoading(true);
    setReloadTick((t) => t + 1);
    setCountsTick((t) => t + 1);
  }

  function openAdd() {
    setModalError("");
    setForm(emptyCuratorForm);
    setEditTarget(null);
    setShowAddModal(true);
  }

  function openEdit(curator) {
    setModalError("");
    setForm({
      fullName: curator.fullName || "",
      email: curator.email || "",
      password: "",
      phone: curator.phone || "",
      specialization: curator.specialization || "",
      region: curator.region || "",
      capacity: curator.capacity ?? 8,
      bio: curator.bio || "",
      status: curator.rawStatus || "ACTIVE",
    });
    setShowAddModal(false);
    setEditTarget(curator);
  }

  async function handleSaveCurator(e) {
    e.preventDefault();
    if (!form.fullName.trim()) return;
    if (!editTarget && (!form.email.trim() || !form.password)) return;

    setSubmitting(true);
    setModalError("");
    try {
      if (editTarget) {
        await curatorsApi.update(editTarget.id, {
          fullName: form.fullName,
          phone: form.phone,
          specialization: form.specialization,
          region: form.region,
          capacity: Number(form.capacity),
          status: form.status,
          bio: form.bio,
        });
        setEditTarget(null);
        setFeedback({
          type: "success",
          text: tr(`Curator ${form.fullName} updated.`, `Куратор ${form.fullName} обновлён.`),
        });
      } else {
        await curatorsApi.create({
          fullName: form.fullName,
          email: form.email,
          password: form.password,
          phone: form.phone,
          specialization: form.specialization,
          region: form.region,
          capacity: Number(form.capacity),
          status: form.status,
          bio: form.bio,
        });
        setShowAddModal(false);
        setFeedback({
          type: "success",
          text: tr(`Curator ${form.fullName} created.`, `Куратор ${form.fullName} создан.`),
        });
      }
      await refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not save curator.", "Не удалось сохранить куратора."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function openViewCurator(curator) {
    setViewTarget(curator);
    setViewDetail(null);
    setViewWorkload(null);
    setViewLoading(true);
    try {
      const [detail, workload] = await Promise.all([
        curatorsApi.getById(curator.id),
        curatorsApi.getWorkload(curator.id),
      ]);
      setViewDetail(detail);
      setViewWorkload(workload);
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not load curator details.", "Не удалось загрузить профиль куратора."),
      });
    } finally {
      setViewLoading(false);
    }
  }

  async function openAssignStudents(curator) {
    setModalError("");
    setAssignTarget(curator);
    setSelectedStudentIds([]);
    setAssignmentRole("PRIMARY");
    setAssignReason("");
    setAssignLoading(true);
    try {
      const res = await studentsApi.list({ status: "ACTIVE", limit: 100 });
      setActiveStudents(res.data || []);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not load active students.", "Не удалось загрузить активных студентов."),
      );
    } finally {
      setAssignLoading(false);
    }
  }

  function toggleStudentCheck(id) {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleAssignStudentsSubmit() {
    if (!assignTarget || selectedStudentIds.length === 0) return;
    setAssignSubmitting(true);
    setModalError("");
    try {
      const res = await curatorsApi.assignStudents(assignTarget.id, {
        studentIds: selectedStudentIds,
        assignmentRole,
        reason: assignReason || undefined,
      });
      setAssignTarget(null);
      setFeedback({
        type: "success",
        text: tr(
          `Assigned ${res.assignedCount} student(s) as ${res.assignmentRole} to ${assignTarget.name}.`,
          `Назначено студентов: ${res.assignedCount} (${res.assignmentRole}) куратору ${assignTarget.name}.`,
        ),
      });
      await refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to assign students.", "Не удалось назначить студентов."),
      );
    } finally {
      setAssignSubmitting(false);
    }
  }

  async function handleToggleStatusConfirm() {
    if (!confirmStatusToggle) return;
    const nextStatus =
      confirmStatusToggle.rawStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    try {
      await curatorsApi.update(confirmStatusToggle.id, { status: nextStatus });
      setFeedback({
        type: "success",
        text: tr(
          `Curator ${confirmStatusToggle.name} marked ${nextStatus}.`,
          `Статус куратора ${confirmStatusToggle.name} обновлён на ${nextStatus}.`,
        ),
      });
      setConfirmStatusToggle(null);
      await refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not update curator status.", "Не удалось изменить статус куратора."),
      });
      setConfirmStatusToggle(null);
    }
  }

  async function handleArchiveConfirm() {
    if (!confirmArchive) return;
    try {
      await curatorsApi.archive(confirmArchive.id);
      setFeedback({
        type: "success",
        text: tr(
          `Curator ${confirmArchive.name} archived and active assignments closed (history preserved).`,
          `Куратор ${confirmArchive.name} перенесён в архив, активные назначения закрыты с сохранением истории.`,
        ),
      });
      setConfirmArchive(null);
      await refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not archive curator.", "Не удалось архивировать куратора."),
      });
      setConfirmArchive(null);
    }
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
              "Manage curator accounts, monitor real workload utilization, and assign Primary or Secondary student rosters.",
              "Управляйте аккаунтами кураторов, отслеживайте реальную нагрузку и назначайте студентов как основных или дополнительных.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={refreshAll}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {tr("Refresh", "Обновить")}
          </button>
          <button type="button" className={styles.primaryButton} onClick={openAdd}>
            <Plus size={16} />
            {tr("Add curator", "Добавить куратора")}
          </button>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            fontSize: 13.5,
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            background: feedback.type === "error" ? "#fef2f2" : "#ecfdf5",
            color: feedback.type === "error" ? "#991b1b" : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : "1px solid #a7f3d0",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <UserCheck size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Curators", "Всего кураторов")}</span>
            <strong>{counts.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Curators", "Активные кураторы")}</span>
            <strong>{counts.active}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Primary Student Assignments", "Основных назначений студентов")}</span>
            <strong>{counts.assignedActive}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Active", "On Leave", "Inactive", "Archived"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`${styles.filterPill} ${
                  statusFilter === tab ? styles.filterPillActive : ""
                }`}
                onClick={() => {
                  setStatusFilter(tab);
                  setPage(1);
                }}
              >
                {translateStatus(tab)}
              </button>
            ))}
          </div>

          <div className={styles.controlsRight}>
            <select
              aria-label={tr("Sort curators", "Сортировка")}
              className={styles.selectInput}
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split(":");
                setSortBy(field);
                setSortOrder(order);
                setPage(1);
              }}
            >
              <option value="createdAt:desc">{tr("Newest first", "Сначала новые")}</option>
              <option value="fullName:asc">{tr("Name A–Z", "Имя А–Я")}</option>
              <option value="capacity:desc">{tr("Highest capacity", "По лимиту")}</option>
              <option value="rating:desc">{tr("Highest rating", "По рейтингу")}</option>
            </select>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search name, email, specialty...", "Поиск по имени, email, специализации...")}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error ? (
          <div className={styles.emptyState}>
            <ShieldAlert size={30} />
            <h3>{tr("Could not load curators", "Ошибка загрузки кураторов")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={loadCurators}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : loading ? (
          <div className={styles.emptyState}>
            <UserCheck size={30} />
            <h3>{tr("Loading curators...", "Загрузка кураторов...")}</h3>
          </div>
        ) : curators.length === 0 ? (
          <div className={styles.emptyState}>
            <UserCheck size={30} />
            <h3>{tr("No curators match your filters", "Нет кураторов по фильтрам")}</h3>
            <p>
              {counts.total === 0
                ? tr("Add your first curator account to assign students.", "Создайте первого куратора для распределения студентов.")
                : tr("Adjust your search query or status filter.", "Измените поисковый запрос или фильтр статуса.")}
            </p>
            {counts.total === 0 && (
              <button type="button" className={styles.primaryButton} onClick={openAdd}>
                <Plus size={15} />
                {tr("Add curator", "Добавить куратора")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Name", "Имя")}</th>
                    <th>{tr("Email & Region", "Email и регион")}</th>
                    <th>{tr("Primary / Capacity", "Основных / Лимит")}</th>
                    <th>{tr("Workload", "Нагрузка")}</th>
                    <th>{tr("Avg Progress", "Ср. прогресс")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {curators.map((curator) => {
                    const wl = curator.workload || {};
                    const workloadPct = Math.min(100, wl.workloadUtilizationPercent || 0);
                    return (
                      <tr key={curator.id}>
                        <td>
                          <div className={styles.personCell}>
                            <div className={styles.avatarSm}>{curator.initials}</div>
                            <div className={styles.personMeta}>
                              <strong>{curator.name}</strong>
                              <span>{curator.specialization || tr("General Mentorship", "Общее менторство")}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{curator.email}</strong>
                            <span>{curator.region || "—"}</span>
                          </div>
                        </td>
                        <td>
                          <div>
                            <strong>{wl.activePrimaryCount ?? 0}</strong> / {curator.capacity}
                            {(wl.activeSecondaryCount ?? 0) > 0 && (
                              <span style={{ display: "block", fontSize: 11.5, color: "#64748b" }}>
                                +{wl.activeSecondaryCount} {tr("secondary", "доп.")}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className={styles.progressMiniWrap}>
                            <div className={styles.progressMiniTrack}>
                              <div
                                className={styles.progressMiniFill}
                                style={{
                                  width: `${workloadPct}%`,
                                  background: workloadPct > 85 ? "#dc9227" : "#1769ea",
                                }}
                              />
                            </div>
                            <span className={styles.progressMiniLabel}>{workloadPct}%</span>
                          </div>
                        </td>
                        <td>
                          <span className={`${styles.badge} ${styles.badgeBlue}`}>
                            {wl.averageStudentProgressPercent ?? 0}%
                          </span>
                        </td>
                        <td>
                          <StatusBadge value={curator.isArchived ? "Archived" : curator.status} />
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("View curator profile & workload", "Просмотр профиля и нагрузки")}
                              aria-label={tr(`View ${curator.name}`, `Просмотр ${curator.name}`)}
                              onClick={() => openViewCurator(curator)}
                            >
                              <Eye size={14} />
                            </button>
                            {!curator.isArchived && (
                              <>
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
                                  disabled={curator.rawStatus !== "ACTIVE"}
                                  onClick={() => openAssignStudents(curator)}
                                >
                                  <UserPlus size={13} />
                                  {tr("Assign", "Назначить")}
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${
                                    curator.rawStatus === "ACTIVE" ? styles.iconActionDanger : ""
                                  }`}
                                  title={
                                    curator.rawStatus === "ACTIVE"
                                      ? tr("Deactivate curator", "Деактивировать куратора")
                                      : tr("Reactivate curator", "Активировать куратора")
                                  }
                                  aria-label={tr(`Toggle ${curator.name}`, `Переключить ${curator.name}`)}
                                  onClick={() => setConfirmStatusToggle(curator)}
                                >
                                  <Power size={14} />
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                  title={tr("Archive curator", "Архивировать куратора")}
                                  aria-label={tr(`Archive ${curator.name}`, `Архивировать ${curator.name}`)}
                                  onClick={() => setConfirmArchive(curator)}
                                >
                                  <Archive size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 20px",
                borderTop: "1px solid #eef2f7",
                fontSize: 13,
                color: "#64748b",
              }}
            >
              <span>
                {tr(
                  `Showing page ${meta.page} of ${meta.totalPages} (${meta.total} total)`,
                  `Страница ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
                )}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} />
                  {tr("Previous", "Назад")}
                </button>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                >
                  {tr("Next", "Далее")}
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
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
            "Manage curator account, specialization, capacity, and status.",
            "Настройка аккаунта куратора, специализации, лимита студентов и статуса.",
          )}
          onClose={() => {
            setShowAddModal(false);
            setEditTarget(null);
          }}
        >
          <form onSubmit={handleSaveCurator}>
            {modalError && (
              <div
                style={{
                  marginBottom: 14,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#991b1b",
                  fontSize: 13,
                }}
              >
                {modalError}
              </div>
            )}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Full Name *", "Полное имя *")}</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                  placeholder={tr("e.g. Laura White", "напр. Лаура Уайт")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Email *", "Email *")}</label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editTarget)}
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="curator@wise.edu"
                />
              </div>
            </div>

            {!editTarget && (
              <div className={styles.formField}>
                <label>{tr("Initial Password *", "Начальный пароль *")}</label>
                <input
                  type="password"
                  required
                  minLength={10}
                  value={form.password}
                  onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder={tr(
                    "Min 10 chars, uppercase + lowercase + number",
                    "Мин. 10 символов, заглавная, строчная буква и цифра",
                  )}
                />
              </div>
            )}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Capacity (1–50)", "Лимит студентов (1–50)")}</label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={form.capacity}
                  onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Specialization", "Специализация")}</label>
                <input
                  value={form.specialization}
                  onChange={(e) => setForm((p) => ({ ...p, specialization: e.target.value }))}
                  placeholder={tr("e.g. US Liberal Arts & STEM", "напр. US Liberal Arts & STEM")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Region", "Целевой регион")}</label>
                <input
                  value={form.region}
                  onChange={(e) => setForm((p) => ({ ...p, region: e.target.value }))}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Status", "Статус")}</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="ACTIVE">{translateStatus("Active")}</option>
                <option value="ON_LEAVE">{translateStatus("On Leave")}</option>
                {editTarget && <option value="INACTIVE">{translateStatus("Inactive")}</option>}
              </select>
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
              <button type="submit" className={styles.primaryButton} disabled={submitting}>
                {submitting
                  ? tr("Saving...", "Сохранение...")
                  : editTarget
                    ? tr("Save changes", "Сохранить изменения")
                    : tr("Add curator", "Добавить куратора")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* View Curator Profile & Workload Modal */}
      {viewTarget && (
        <Modal
          title={viewTarget.name}
          subtitle={`${viewTarget.specialization || tr("Mentorship", "Менторство")} · ${viewTarget.region || "—"}`}
          onClose={() => setViewTarget(null)}
        >
          {viewLoading ? (
            <p style={{ fontSize: 13.5, color: "#64748b" }}>
              {tr("Loading curator workload & roster...", "Загрузка нагрузки и списка студентов...")}
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 13, color: "#475569" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Mail size={14} color="#1769ea" /> {viewTarget.email}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Phone size={14} color="#1769ea" /> {viewTarget.phone || "—"}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Globe2 size={14} color="#1769ea" /> {viewTarget.region || "—"}
                </span>
                {viewTarget.rating !== null && (
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Star size={14} color="#e59a24" /> {viewTarget.rating} {tr("rating", "рейтинг")}
                  </span>
                )}
              </div>

              {viewWorkload && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                  <div style={{ padding: 10, borderRadius: 10, background: "#f8fafd", border: "1px solid #e8edf5" }}>
                    <span style={{ fontSize: 11.5, color: "#64748b", display: "block" }}>
                      {tr("Utilization", "Загрузка")}
                    </span>
                    <strong style={{ fontSize: 16 }}>
                      {viewDetail?.workload?.workloadUtilizationPercent ?? 0}%
                    </strong>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "#f8fafd", border: "1px solid #e8edf5" }}>
                    <span style={{ fontSize: 11.5, color: "#64748b", display: "block" }}>
                      {tr("Pending Reviews", "На проверке")}
                    </span>
                    <strong style={{ fontSize: 16 }}>
                      {viewWorkload.pendingReviewsCount ?? 0}
                    </strong>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "#f8fafd", border: "1px solid #e8edf5" }}>
                    <span style={{ fontSize: 11.5, color: "#64748b", display: "block" }}>
                      {tr("Overdue Tasks", "Просрочено")}
                    </span>
                    <strong style={{ fontSize: 16 }}>
                      {viewWorkload.overdueAssignmentsCount ?? 0}
                    </strong>
                  </div>
                </div>
              )}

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
                <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>
                  {tr("Assigned Active Students", "Назначенные активные студенты")} (
                  {viewDetail?.studentAssignments?.length ?? 0})
                </strong>
                <div className={styles.listStack}>
                  {!viewDetail?.studentAssignments?.length ? (
                    <span style={{ fontSize: 12.5, color: "#7d8ba0" }}>
                      {tr("No active students currently assigned.", "Активные студенты пока не назначены.")}
                    </span>
                  ) : (
                    viewDetail.studentAssignments.map((a) => (
                      <div className={styles.listRow} key={a.assignmentId}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <Link
                            href={`/admin/students/${a.student?.id}`}
                            className={styles.viewAll}
                          >
                            {a.student?.name}
                          </Link>
                          <span
                            className={`${styles.badge} ${
                              a.assignmentRole === "PRIMARY"
                                ? styles.badgeBlue
                                : styles.badgePurple
                            }`}
                          >
                            {a.assignmentRole}
                          </span>
                        </div>
                        <span style={{ fontSize: 12, color: "#64748b" }}>
                          {a.student?.progress ?? 0}% {tr("progress", "прогресс")}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </Modal>
      )}

      {/* Batch Assign Students Modal */}
      {assignTarget && (
        <Modal
          title={tr(`Assign Students — ${assignTarget.name}`, `Назначить студентов — ${assignTarget.name}`)}
          subtitle={tr(
            "Select one or more active students to assign as Primary or Secondary curator.",
            "Выберите одного или нескольких студентов для назначения основным или дополнительным куратором.",
          )}
          onClose={() => setAssignTarget(null)}
        >
          {modalError && (
            <div style={{ marginBottom: 12, padding: "10px 12px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>
              {modalError}
            </div>
          )}

          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>{tr("Assignment Role", "Роль назначения")}</label>
              <select
                value={assignmentRole}
                onChange={(e) => {
                  setAssignmentRole(e.target.value);
                  setSelectedStudentIds([]);
                }}
              >
                <option value="PRIMARY">{tr("PRIMARY (Full access, counts toward capacity)", "PRIMARY (Полный доступ)")}</option>
                <option value="SECONDARY">{tr("SECONDARY (Read-only advisory)", "SECONDARY (Только чтение)")}</option>
              </select>
            </div>
            <div className={styles.formField}>
              <label>{tr("Reason (optional)", "Причина (необязательно)")}</label>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder={tr("e.g. Cohort balancing", "напр. Балансировка нагрузки")}
              />
            </div>
          </div>

          {assignLoading ? (
            <p style={{ fontSize: 13, color: "#64748b" }}>
              {tr("Loading active students...", "Загрузка студентов...")}
            </p>
          ) : activeStudents.length === 0 ? (
            <p style={{ fontSize: 13, color: "#64748b" }}>
              {tr("No active students available to assign.", "Нет активных студентов для назначения.")}
            </p>
          ) : (
            <div className={styles.checkListBox}>
              {activeStudents.map((stu) => {
                const alreadyAssignedRole = stu.curatorAssignments?.find(
                  (a) => a.curatorId === assignTarget.id && a.isActive,
                )?.assignmentRole;
                const disabled =
                  assignmentRole === "SECONDARY"
                    ? Boolean(alreadyAssignedRole)
                    : alreadyAssignedRole === "PRIMARY";
                const checked = selectedStudentIds.includes(stu.id);

                return (
                  <label
                    className={styles.checkListItem}
                    key={stu.id}
                    style={{ opacity: disabled ? 0.55 : 1 }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => toggleStudentCheck(stu.id)}
                      />
                      <strong>{stu.name}</strong>
                      <span style={{ color: "#7d8ba0", fontSize: 12 }}>
                        ({stu.major || tr("Undecided", "Без спец.")})
                      </span>
                    </span>
                    {alreadyAssignedRole ? (
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {tr("Already", "Уже")}: {alreadyAssignedRole}
                      </span>
                    ) : stu.primaryCurator ? (
                      <span className={`${styles.badge} ${styles.badgeMuted}`}>
                        {tr("Primary:", "Основной:")} {stu.primaryCurator.curatorName}
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          )}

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
              disabled={assignSubmitting || selectedStudentIds.length === 0}
              onClick={handleAssignStudentsSubmit}
            >
              {assignSubmitting
                ? tr("Assigning...", "Назначение...")
                : tr(
                    `Assign (${selectedStudentIds.length})`,
                    `Назначить (${selectedStudentIds.length})`,
                  )}
            </button>
          </div>
        </Modal>
      )}

      {/* Deactivate / Reactivate Confirmation */}
      {confirmStatusToggle && (
        <ConfirmDialog
          title={
            confirmStatusToggle.rawStatus === "ACTIVE"
              ? tr("Deactivate Curator?", "Деактивировать куратора?")
              : tr("Reactivate Curator?", "Активировать куратора?")
          }
          message={
            confirmStatusToggle.rawStatus === "ACTIVE"
              ? tr(
                  `Deactivating ${confirmStatusToggle.name} marks them Inactive so no new students are routed to them.`,
                  `Деактивация ${confirmStatusToggle.name} переведёт профиль в статус Неактивен — новые студенты не будут назначаться.`,
                )
              : tr(
                  `Reactivating ${confirmStatusToggle.name} restores their Active mentorship status.`,
                  `Активация ${confirmStatusToggle.name} вернёт статус Активен для кураторства.`,
                )
          }
          confirmLabel={
            confirmStatusToggle.rawStatus === "ACTIVE"
              ? tr("Deactivate", "Деактивировать")
              : tr("Reactivate", "Активировать")
          }
          danger={confirmStatusToggle.rawStatus === "ACTIVE"}
          onCancel={() => setConfirmStatusToggle(null)}
          onConfirm={handleToggleStatusConfirm}
        />
      )}

      {/* Archive Curator Confirmation */}
      {confirmArchive && (
        <ConfirmDialog
          title={tr("Archive Curator Account?", "Архивировать аккаунт куратора?")}
          message={tr(
            `Archiving ${confirmArchive.name} revokes active sessions and closes active assignments while preserving full assignment history.`,
            `Архивация ${confirmArchive.name} отзовёт активные сессии и закроет текущие назначения с сохранением истории.`,
          )}
          confirmLabel={tr("Archive Curator", "Архивировать куратора")}
          danger
          onCancel={() => setConfirmArchive(null)}
          onConfirm={handleArchiveConfirm}
        />
      )}
    </div>
  );
}
