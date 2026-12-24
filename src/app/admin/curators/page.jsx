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
  Trash2,
  KeyRound,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import { mapUiStatusToCuratorEnum } from "../../../lib/apiMappers";
import CredentialsRevealModal from "../../../components/common/CredentialsRevealModal";
import PresenceBadge from "../../../components/common/PresenceBadge";
import WiseSelect from "../../../components/common/WiseSelect";
import StaffMemberLearningAccessEditor from "../../../components/learning/components/StaffMemberLearningAccessEditor/StaffMemberLearningAccessEditor";

const PAGE_LIMIT = 15;

const emptyCuratorForm = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  photoUrl: "",
  specialization: "",
  region: "USA & Canada",
  capacity: 50,
  bio: "",
  status: "PENDING",
  timezone: "UTC",
  locale: "EN",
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
  const [assignReason, setAssignReason] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Status toggle, Archive & Permanent Delete confirmations
  const [confirmStatusToggle, setConfirmStatusToggle] = useState(null);
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [createdCredentials, setCreatedCredentials] = useState(null);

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
    const parts = String(curator.fullName || "").trim().split(/\s+/);
    setForm({
      firstName: parts[0] || "",
      lastName: parts.slice(1).join(" ") || "",
      email: curator.email || "",
      phone: curator.phone || "",
      photoUrl: curator.photoUrl || "",
      specialization: curator.specialization || "",
      region: curator.region || "",
      capacity: curator.capacity ?? 50,
      bio: curator.bio || "",
      status: curator.rawStatus || "ACTIVE",
      timezone: curator.timezone || "UTC",
      locale: curator.locale || "EN",
    });
    setShowAddModal(false);
    setEditTarget(curator);
  }

  async function handleSaveCurator(e) {
    e.preventDefault();
    const fullName = [form.firstName.trim(), form.lastName.trim()]
      .filter(Boolean)
      .join(" ");
    if (!fullName) return;
    if (!form.email.trim()) return;

    setSubmitting(true);
    setModalError("");
    try {
      if (editTarget) {
        await curatorsApi.update(editTarget.id, {
          email: form.email,
          fullName,
          phone: form.phone,
          photoUrl: form.photoUrl.trim() ? form.photoUrl.trim() : null,
          specialization: form.specialization,
          region: form.region,
          capacity: Number(form.capacity),
          status: form.status,
          bio: form.bio,
          timezone: form.timezone,
          locale: form.locale,
        });
        setEditTarget(null);
        setFeedback({
          type: "success",
          text: tr(`Curator ${fullName} updated.`, `Куратор ${fullName} обновлён.`),
        });
      } else {
        const created = await curatorsApi.create({
          firstName: form.firstName,
          lastName: form.lastName,
          fullName,
          email: form.email,
          phone: form.phone,
          specialization: form.specialization,
          region: form.region,
          capacity: Number(form.capacity) || 50,
          bio: form.bio,
          timezone: form.timezone,
          locale: form.locale,
        });
        setShowAddModal(false);
        if (created?.generatedCredentials) {
          setCreatedCredentials(created.generatedCredentials);
        }
        setFeedback({
          type: "success",
          text: tr(
            `Curator ${fullName} created with PENDING status (activation required on first login).`,
            `Куратор ${fullName} создан в статусе PENDING (требуется активация при первом входе).`,
          ),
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

  async function handleViewCredentials(curator) {
    try {
      const creds = await curatorsApi.getCredentials(curator.id);
      if (!creds?.password) {
        setFeedback({
          type: "error",
          text: tr(
            `No stored auto-generated password for ${curator.name} (created before credential storage).`,
            `Для ${curator.name} нет сохранённого автопароля (создан ранее).`,
          ),
        });
        return;
      }
      setCreatedCredentials({
        email: creds.email,
        password: creds.password,
        fullName: creds.fullName,
        role: "CURATOR",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not load curator password.", "Не удалось загрузить пароль куратора."),
      });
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
        assignmentRole: "PRIMARY",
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

  async function handleDeleteConfirm() {
    if (!confirmDelete) return;
    try {
      await curatorsApi.delete(confirmDelete.id);
      setFeedback({
        type: "success",
        text: tr(
          `Curator ${confirmDelete.name} permanently deleted.`,
          `Куратор ${confirmDelete.name} удалён навсегда.`,
        ),
      });
      setConfirmDelete(null);
      await refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not delete curator.", "Не удалось удалить куратора."),
      });
      setConfirmDelete(null);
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
              "Manage curator accounts, monitor real workload utilization, view credentials, and assign student rosters.",
              "Управляйте аккаунтами кураторов, отслеживайте нагрузку, просматривайте доступы и назначайте студентов.",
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
            background: feedback.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            color: feedback.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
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
            {["All", "Pending", "Active", "On Leave", "Inactive", "Archived"].map((tab) => (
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
            <WiseSelect
              ariaLabel={tr("Sort curators", "Сортировка")}
              value={`${sortBy}:${sortOrder}`}
              onChange={(val) => {
                const [field, order] = val.split(":");
                setSortBy(field);
                setSortOrder(order);
                setPage(1);
              }}
              options={[
                { value: "createdAt:desc", label: tr("Newest first", "Сначала новые") },
                { value: "fullName:asc", label: tr("Name A–Z", "Имя А–Я") },
                { value: "capacity:desc", label: tr("Highest capacity", "По лимиту") },
                { value: "rating:desc", label: tr("Highest rating", "По рейтингу") },
              ]}
              style={{ minWidth: 165 }}
            />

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
                    <th>{tr("Students / Capacity", "Студентов / Лимит")}</th>
                    <th>{tr("Workload", "Нагрузка")}</th>
                    <th>{tr("Avg Progress", "Ср. прогресс")}</th>
                    <th>{tr("Presence", "Присутствие")}</th>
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
                          </div>
                        </td>
                        <td>
                          <div className={styles.progressMiniWrap}>
                            <div className={styles.progressMiniTrack}>
                              <div
                                className={styles.progressMiniFill}
                                style={{
                                  width: `${workloadPct}%`,
                                  background: workloadPct > 85 ? "var(--wise-warning-text)" : "var(--wise-accent)",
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
                          <PresenceBadge
                            presence={curator.presence}
                            lastSeenAt={curator.lastSeenAt}
                            compact
                          />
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
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("View login password (Admin only)", "Посмотреть пароль (только админ)")}
                              aria-label={tr(`View password for ${curator.name}`, `Посмотреть пароль ${curator.name}`)}
                              onClick={() => handleViewCredentials(curator)}
                            >
                              <KeyRound size={14} />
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
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              title={tr("Delete curator permanently", "Удалить куратора навсегда")}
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

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 20px",
                borderTop: "1px solid var(--wise-border)",
                fontSize: 13,
                color: "var(--wise-muted)",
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
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                }}
              >
                {modalError}
              </div>
            )}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("First Name *", "Имя *")}</label>
                <input
                  required
                  value={form.firstName}
                  onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
                  placeholder={tr("e.g. Laura", "напр. Лаура")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Last Name *", "Фамилия *")}</label>
                <input
                  required
                  value={form.lastName}
                  onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                  placeholder={tr("e.g. White", "напр. Уайт")}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Email *", "Email *")}</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="curator@wise.edu"
              />
            </div>

            {editTarget && (
              <div className={styles.formField}>
                <label>{tr("Profile Photo URL", "URL фото профиля")}</label>
                <input
                  type="url"
                  value={form.photoUrl}
                  onChange={(e) => setForm((p) => ({ ...p, photoUrl: e.target.value }))}
                  placeholder="https://... or /assets/..."
                />
              </div>
            )}

            {!editTarget && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-info-bg)",
                  border: "1px solid var(--wise-info-border)",
                  color: "var(--wise-info-text)",
                  fontSize: 12.5,
                }}
              >
                <KeyRound size={15} style={{ flexShrink: 0 }} />
                <span>
                  {tr(
                    "New curators start with PENDING status and must confirm activation on first login. An 8-character password will be auto-generated immediately.",
                    "Новые кураторы создаются в статусе PENDING и должны подтвердить активацию при первом входе. 8-символьный пароль сгенерируется автоматически.",
                  )}
                </span>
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

            {editTarget && (
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={form.status}
                  onChange={(val) => setForm((p) => ({ ...p, status: val }))}
                  options={[
                    { value: "PENDING", label: translateStatus("Pending") },
                    { value: "ACTIVE", label: translateStatus("Active") },
                    { value: "ON_LEAVE", label: translateStatus("On Leave") },
                    { value: "INACTIVE", label: translateStatus("Inactive") },
                  ]}
                />
              </div>
            )}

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
          maxWidth={680}
        >
          {viewLoading ? (
            <p style={{ fontSize: 13.5, color: "var(--wise-muted)" }}>
              {tr("Loading curator workload & roster...", "Загрузка нагрузки и списка студентов...")}
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 13, color: "var(--wise-text-secondary)", alignItems: "center" }}>
                <PresenceBadge presence={viewDetail?.presence || viewTarget.presence} lastSeenAt={viewDetail?.lastSeenAt || viewTarget.lastSeenAt} />
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Mail size={14} color="var(--wise-accent-text)" /> {viewTarget.email}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Phone size={14} color="var(--wise-accent-text)" /> {viewTarget.phone || "—"}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Globe2 size={14} color="var(--wise-accent-text)" /> {viewTarget.region || "—"}
                </span>
                {viewTarget.rating !== null && (
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Star size={14} color="#e59a24" /> {viewTarget.rating} {tr("rating", "рейтинг")}
                  </span>
                )}
              </div>

              {viewWorkload && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                  <div style={{ padding: 10, borderRadius: 10, background: "var(--wise-surface-alt)", border: "1px solid var(--wise-border)" }}>
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)", display: "block" }}>
                      {tr("Utilization", "Загрузка")}
                    </span>
                    <strong style={{ fontSize: 16 }}>
                      {viewDetail?.workload?.workloadUtilizationPercent ?? 0}%
                    </strong>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "var(--wise-surface-alt)", border: "1px solid var(--wise-border)" }}>
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)", display: "block" }}>
                      {tr("Pending Reviews", "На проверке")}
                    </span>
                    <strong style={{ fontSize: 16 }}>
                      {viewWorkload.pendingReviewsCount ?? 0}
                    </strong>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: "var(--wise-surface-alt)", border: "1px solid var(--wise-border)" }}>
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)", display: "block" }}>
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
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                  fontSize: 13,
                  color: "var(--wise-text)",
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
                    <span style={{ fontSize: 12.5, color: "var(--wise-muted)" }}>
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
                        <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                          {a.student?.progress ?? 0}% {tr("progress", "прогресс")}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {(viewDetail?.userId || viewTarget.userId) && !viewTarget.isArchived && (
                <div style={{ paddingTop: 12, borderTop: "1px solid var(--wise-border)" }}>
                  <StaffMemberLearningAccessEditor
                    staffUserId={viewDetail?.userId || viewTarget.userId}
                    compact
                  />
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {/* Batch Assign Students Modal */}
      {assignTarget && (
        <Modal
          title={tr(`Assign Students — ${assignTarget.name}`, `Назначить студентов — ${assignTarget.name}`)}
          subtitle={tr(
            "Select one or more active students to assign to this curator.",
            "Выберите одного или нескольких активных студентов для закрепления за этим куратором.",
          )}
          onClose={() => setAssignTarget(null)}
        >
          {modalError && (
            <div style={{ marginBottom: 12, padding: "10px 12px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
              {modalError}
            </div>
          )}

          <div className={styles.formField}>
            <label>{tr("Reason (optional)", "Причина (необязательно)")}</label>
            <input
              value={assignReason}
              onChange={(e) => setAssignReason(e.target.value)}
              placeholder={tr("e.g. Cohort balancing", "напр. Балансировка нагрузки")}
            />
          </div>

          {assignLoading ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Loading active students...", "Загрузка студентов...")}
            </p>
          ) : activeStudents.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No active students available to assign.", "Нет активных студентов для назначения.")}
            </p>
          ) : (
            <div className={styles.checkListBox}>
              {activeStudents.map((stu) => {
                const alreadyAssignedRole = stu.curatorAssignments?.find(
                  (a) => a.curatorId === assignTarget.id && a.isActive,
                )?.assignmentRole;
                const disabled = alreadyAssignedRole === "PRIMARY";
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
                      <span style={{ color: "var(--wise-muted)", fontSize: 12 }}>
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

      {/* Permanent Delete Curator Confirmation */}
      {confirmDelete && (
        <ConfirmDialog
          title={tr("Delete Curator Permanently?", "Удалить куратора навсегда?")}
          message={tr(
            `Permanently deleting ${confirmDelete.name} (${confirmDelete.email}) will remove their curator profile and user account from PostgreSQL. Students remain intact.`,
            `Удаление ${confirmDelete.name} (${confirmDelete.email}) навсегда удалит профиль и аккаунт куратора из базы данных. Студенты при этом сохраняются.`,
          )}
          confirmLabel={tr("Delete Permanently", "Удалить навсегда")}
          danger
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}

      <CredentialsRevealModal
        credentials={createdCredentials}
        onClose={() => setCreatedCredentials(null)}
      />
    </div>
  );
}
