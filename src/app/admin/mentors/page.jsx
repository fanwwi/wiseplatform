"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  UserCog,
  Users,
  Clock3,
  Plus,
  Search,
  Eye,
  Pencil,
  UserPlus,
  Power,
  CheckCircle2,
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
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import { mapUiStatusToCuratorEnum } from "../../../lib/apiMappers";
import CredentialsRevealModal from "../../../components/common/CredentialsRevealModal";
import PresenceBadge from "../../../components/common/PresenceBadge";
import WiseSelect from "../../../components/common/WiseSelect";

const PAGE_LIMIT = 15;

const emptyMentorForm = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  photoUrl: "",
  specialization: "",
  region: "USA & Europe",
  capacity: 50,
  bio: "",
  status: "PENDING",
  timezone: "UTC",
  locale: "EN",
};

export default function AdminMentorsPage() {
  const { tr, translateStatus } = useLanguage();

  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState("desc");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [mentors, setMentors] = useState([]);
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
  const [form, setForm] = useState(emptyMentorForm);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  // Assign students modal
  const [assignTarget, setAssignTarget] = useState(null);
  const [activeStudents, setActiveStudents] = useState([]);
  const [assignLoading, setAssignLoading] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [assignReason, setAssignReason] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Confirm dialogs & credentials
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

  const loadMentors = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  const refreshAll = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
    setCountsTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchCounts() {
      try {
        const [allRes, activeRes] = await Promise.all([
          mentorsApi.list({ page: 1, limit: 100, includeArchived: false }),
          mentorsApi.list({ page: 1, limit: 1, status: "ACTIVE", includeArchived: false }),
        ]);
        if (!active) return;
        const assignedSum = (allRes.data || []).reduce(
          (sum, m) => sum + Number(m.workload?.activeStudentCount || 0),
          0,
        );
        setCounts({
          total: allRes.meta.total,
          active: activeRes.meta.total,
          assignedActive: assignedSum,
        });
      } catch {
        // ignore count failures
      }
    }
    void fetchCounts();
    return () => {
      active = false;
    };
  }, [countsTick]);

  useEffect(() => {
    let active = true;
    async function fetchList() {
      const includeArchived = statusFilter === "Archived";
      const statusEnum =
        statusFilter === "Archived" ? undefined : mapUiStatusToCuratorEnum(statusFilter);
      try {
        const res = await mentorsApi.list({
          page,
          limit: PAGE_LIMIT,
          includeArchived,
          status: statusEnum,
          search: debouncedSearch || undefined,
          sortBy,
          sortOrder,
        });
        if (!active) return;
        const filteredRows =
          statusFilter === "Archived"
            ? (res.data || []).filter((m) => m.isArchived)
            : res.data || [];
        setMentors(filteredRows);
        setMeta(res.meta);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load mentors.", "Не удалось загрузить менторов."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchList();
    return () => {
      active = false;
    };
  }, [page, statusFilter, debouncedSearch, sortBy, sortOrder, reloadTick, tr]);

  function openAddModal() {
    setEditTarget(null);
    setModalError("");
    setForm(emptyMentorForm);
    setShowAddModal(true);
  }

  function openEditModal(mentor) {
    const parts = (mentor.fullName || "").trim().split(/\s+/);
    setEditTarget(mentor);
    setModalError("");
    setForm({
      firstName: parts[0] || "",
      lastName: parts.slice(1).join(" "),
      email: mentor.email || "",
      phone: mentor.phone || "",
      photoUrl: mentor.photoUrl || "",
      specialization: mentor.specialization || "",
      region: mentor.region || "",
      capacity: mentor.capacity ?? 50,
      bio: mentor.bio || "",
      status: mentor.rawStatus || "ACTIVE",
      timezone: mentor.timezone || "UTC",
      locale: mentor.locale || "EN",
    });
    setShowAddModal(true);
  }

  async function handleSaveMentor(e) {
    e.preventDefault();
    const fullName = [form.firstName.trim(), form.lastName.trim()]
      .filter(Boolean)
      .join(" ");
    if (!fullName || !form.email.trim()) {
      setModalError(
        tr("Full name and email are required.", "Укажите имя и email ментора."),
      );
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      if (editTarget) {
        await mentorsApi.update(editTarget.id, {
          fullName,
          email: form.email,
          phone: form.phone,
          photoUrl: form.photoUrl.trim() === "" ? null : form.photoUrl.trim(),
          specialization: form.specialization,
          region: form.region,
          capacity: Number(form.capacity) || 50,
          status: form.status,
          bio: form.bio,
          timezone: form.timezone,
          locale: form.locale,
        });
        setFeedback({
          type: "success",
          text: tr(
            `Mentor ${fullName} updated successfully.`,
            `Ментор ${fullName} успешно обновлён.`,
          ),
        });
      } else {
        const created = await mentorsApi.create({
          firstName: form.firstName,
          lastName: form.lastName,
          fullName,
          email: form.email,
          phone: form.phone,
          specialization: form.specialization,
          region: form.region,
          capacity: Number(form.capacity) || 50,
          status: form.status || "PENDING",
          bio: form.bio,
          timezone: form.timezone,
          locale: form.locale,
        });
        if (created?.generatedCredentials) {
          setCreatedCredentials(created.generatedCredentials);
        }
        setFeedback({
          type: "success",
          text: tr(
            `Mentor account for ${fullName} created.`,
            `Аккаунт ментора ${fullName} создан.`,
          ),
        });
      }
      setShowAddModal(false);
      setEditTarget(null);
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not save mentor.", "Не удалось сохранить ментора."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function openAssignModal(mentor) {
    setAssignTarget(mentor);
    setSelectedStudentIds([]);
    setAssignReason("");
    setModalError("");
    setAssignLoading(true);
    try {
      const res = await studentsApi.list({ page: 1, limit: 100, status: "ACTIVE" });
      setActiveStudents(res.data || []);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not load students.", "Не удалось загрузить студентов."),
      );
    } finally {
      setAssignLoading(false);
    }
  }

  async function handleAssignSubmit(e) {
    e.preventDefault();
    if (!assignTarget || selectedStudentIds.length === 0) return;
    setAssignSubmitting(true);
    setModalError("");
    try {
      const res = await mentorsApi.assignStudents(assignTarget.id, {
        studentIds: selectedStudentIds,
        reason: assignReason || undefined,
      });
      setAssignTarget(null);
      setFeedback({
        type: "success",
        text: tr(
          `Assigned ${res.assignedCount ?? selectedStudentIds.length} student(s) to ${assignTarget.name}. Existing curator assignments were preserved.`,
          `Назначено студентов (${res.assignedCount ?? selectedStudentIds.length}) ментору ${assignTarget.name}. Назначения кураторов сохранены.`,
        ),
      });
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not assign students.", "Не удалось назначить студентов."),
      );
    } finally {
      setAssignSubmitting(false);
    }
  }

  async function handleConfirmStatusToggle() {
    if (!confirmStatusToggle) return;
    const mentor = confirmStatusToggle;
    const shouldActivate =
      mentor.rawStatus === "PENDING" || mentor.rawStatus === "INACTIVE";
    try {
      if (shouldActivate) {
        await mentorsApi.activate(mentor.id);
      } else {
        await mentorsApi.deactivate(mentor.id);
      }
      setConfirmStatusToggle(null);
      setFeedback({
        type: "success",
        text: shouldActivate
          ? tr(`Mentor ${mentor.name} activated.`, `Ментор ${mentor.name} активирован.`)
          : tr(`Mentor ${mentor.name} deactivated.`, `Ментор ${mentor.name} деактивирован.`),
      });
      refreshAll();
    } catch (err) {
      setConfirmStatusToggle(null);
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not update mentor status.", "Не удалось изменить статус ментора."),
      });
    }
  }

  async function handleConfirmArchive() {
    if (!confirmArchive) return;
    try {
      await mentorsApi.archive(confirmArchive.id);
      setConfirmArchive(null);
      setFeedback({
        type: "success",
        text: tr(`Mentor ${confirmArchive.name} archived.`, `Ментор ${confirmArchive.name} архивирован.`),
      });
      refreshAll();
    } catch (err) {
      setConfirmArchive(null);
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not archive mentor.", "Не удалось архивировать ментора."),
      });
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    try {
      await mentorsApi.delete(confirmDelete.id);
      setConfirmDelete(null);
      setFeedback({
        type: "success",
        text: tr(`Mentor ${confirmDelete.name} permanently deleted.`, `Ментор ${confirmDelete.name} удалён навсегда.`),
      });
      refreshAll();
    } catch (err) {
      setConfirmDelete(null);
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not delete mentor.", "Не удалось удалить ментора."),
      });
    }
  }

  async function handleViewCredentials(mentor) {
    try {
      const creds = await mentorsApi.getCredentials(mentor.id);
      if (!creds?.password) {
        setFeedback({
          type: "error",
          text: tr(
            "No stored auto-generated password for this mentor.",
            "Для этого ментора нет сохранённого автопароля.",
          ),
        });
        return;
      }
      setCreatedCredentials({
        email: creds.email,
        password: creds.password,
        fullName: creds.fullName,
        role: "MENTOR",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not load credentials.", "Не удалось загрузить пароль."),
      });
    }
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTOR MANAGEMENT", "УПРАВЛЕНИЕ МЕНТОРАМИ")}
          </div>
          <h1>{tr("Mentors", "Менторы")}</h1>
          <p>
            {tr(
              "Create, activate, manage, and monitor Mentor accounts and their student assignments independently of Curators.",
              "Создавайте, активируйте и управляйте аккаунтами менторов и их назначениями студентов независимо от кураторов.",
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
          <button
            type="button"
            className={styles.primaryButton}
            onClick={openAddModal}
          >
            <Plus size={16} />
            {tr("Add Mentor", "Добавить ментора")}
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
            background:
              feedback.type === "error"
                ? "var(--wise-danger-bg)"
                : "var(--wise-success-bg)",
            color:
              feedback.type === "error"
                ? "var(--wise-danger-text)"
                : "var(--wise-success-text)",
            border: `1px solid ${
              feedback.type === "error"
                ? "var(--wise-danger-border)"
                : "var(--wise-success-border)"
            }`,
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
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <UserCog size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Mentors", "Всего менторов")}</span>
            <strong>{counts.total}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Mentors", "Активные менторы")}</span>
            <strong>{counts.active}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Students", "Назначенных студентов")}</span>
            <strong>{counts.assignedActive}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Pending", "Active", "On Leave", "Inactive", "Archived"].map(
              (tab) => (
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
              ),
            )}
          </div>

          <div className={styles.controlsRight}>
            <WiseSelect
              ariaLabel={tr("Sort mentors", "Сортировка менторов")}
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
                { value: "fullName:desc", label: tr("Name Z–A", "Имя Я–А") },
                { value: "capacity:desc", label: tr("Highest capacity", "По квоте") },
              ]}
              style={{ minWidth: 155 }}
            />

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search mentor, email, specialization...", "Поиск ментора, email, специализации...")}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error ? (
          <div className={styles.emptyState}>
            <ShieldAlert size={30} />
            <h3>{tr("Could not load mentors", "Ошибка загрузки менторов")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={loadMentors}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : loading ? (
          <div className={styles.emptyState}>
            <Clock3 size={28} />
            <h3>{tr("Loading mentors...", "Загрузка менторов...")}</h3>
          </div>
        ) : mentors.length === 0 ? (
          <div className={styles.emptyState}>
            <UserCog size={30} />
            <h3>{tr("No mentors found", "Менторы не найдены")}</h3>
            <p>
              {tr(
                "Create a Mentor account to begin assigning students.",
                "Создайте аккаунт ментора, чтобы начать назначать студентов.",
              )}
            </p>
            <button type="button" className={styles.primaryButton} onClick={openAddModal}>
              <Plus size={15} />
              {tr("Add Mentor", "Добавить ментора")}
            </button>
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Mentor", "Ментор")}</th>
                    <th>{tr("Contact & Region", "Контакты и регион")}</th>
                    <th>{tr("Students / Capacity", "Студенты / Квота")}</th>
                    <th>{tr("Avg Progress", "Ср. прогресс")}</th>
                    <th>{tr("Presence", "Присутствие")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {mentors.map((mentor) => {
                    const activeCount = mentor.workload?.activeStudentCount ?? 0;
                    const util = mentor.workload?.workloadUtilizationPercent ?? 0;
                    const isPendingOrInactive =
                      mentor.rawStatus === "PENDING" || mentor.rawStatus === "INACTIVE";
                    return (
                      <tr key={mentor.id}>
                        <td>
                          <Link
                            href={`/admin/mentors/${mentor.id}`}
                            className={styles.personCell}
                            style={{ textDecoration: "none" }}
                          >
                            <div className={styles.avatarSm}>{mentor.initials}</div>
                            <div className={styles.personMeta}>
                              <strong>{mentor.name}</strong>
                              <span>{mentor.specialization || tr("General Mentorship", "Общее менторство")}</span>
                            </div>
                          </Link>
                        </td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{mentor.email}</strong>
                            <span>{mentor.region || "—"}</span>
                          </div>
                        </td>
                        <td>
                          <div className={styles.progressMiniWrap}>
                            <div className={styles.progressMiniTrack}>
                              <div
                                className={styles.progressMiniFill}
                                style={{ width: `${Math.min(100, util)}%` }}
                              />
                            </div>
                            <span className={styles.progressMiniLabel}>
                              {activeCount}/{mentor.capacity}
                            </span>
                          </div>
                        </td>
                        <td>
                          <strong>{mentor.workload?.averageStudentProgressPercent ?? 0}%</strong>
                        </td>
                        <td>
                          <PresenceBadge
                            presence={mentor.presence}
                            lastSeenAt={mentor.lastSeenAt}
                            compact
                          />
                        </td>
                        <td>
                          <StatusBadge value={mentor.isArchived ? "Archived" : mentor.status} />
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <Link
                              href={`/admin/mentors/${mentor.id}`}
                              className={styles.smallButton}
                            >
                              <Eye size={13} />
                              {tr("Profile", "Профиль")}
                            </Link>
                            {!mentor.isArchived && mentor.rawStatus === "ACTIVE" && (
                              <button
                                type="button"
                                className={styles.smallButton}
                                onClick={() => openAssignModal(mentor)}
                              >
                                <UserPlus size={13} />
                                {tr("Assign", "Назначить")}
                              </button>
                            )}
                            {!mentor.isArchived && (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                title={
                                  isPendingOrInactive
                                    ? tr("Activate mentor", "Активировать ментора")
                                    : tr("Deactivate mentor", "Деактивировать ментора")
                                }
                                onClick={() => setConfirmStatusToggle(mentor)}
                              >
                                <Power
                                  size={14}
                                  color={
                                    isPendingOrInactive
                                      ? "var(--wise-success-text)"
                                      : "var(--wise-warning-text)"
                                  }
                                />
                              </button>
                            )}
                            {!mentor.isArchived && (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                title={tr("Edit mentor", "Редактировать")}
                                onClick={() => openEditModal(mentor)}
                              >
                                <Pencil size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("View login password", "Посмотреть пароль")}
                              onClick={() => handleViewCredentials(mentor)}
                            >
                              <KeyRound size={14} />
                            </button>
                            {!mentor.isArchived && (
                              <button
                                type="button"
                                className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                title={tr("Archive mentor", "В архив")}
                                onClick={() => setConfirmArchive(mentor)}
                              >
                                <Archive size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              title={tr("Delete mentor permanently", "Удалить навсегда")}
                              onClick={() => setConfirmDelete(mentor)}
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

            {meta.totalPages > 1 && (
              <nav className={styles.paginationBar}>
                <span className={styles.paginationRange}>
                  {tr(
                    `Page ${meta.page} of ${meta.totalPages} (${meta.total} mentors)`,
                    `Стр. ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
                  )}
                </span>
                <div className={styles.paginationControls}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                    {tr("Previous", "Назад")}
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={page >= meta.totalPages}
                    onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  >
                    {tr("Next", "Далее")}
                    <ChevronRight size={14} />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>

      {/* Add / Edit Mentor Modal */}
      {showAddModal && (
        <Modal
          title={
            editTarget
              ? tr(`Edit Mentor — ${editTarget.name}`, `Редактировать ментора — ${editTarget.name}`)
              : tr("Create New Mentor", "Создать нового ментора")
          }
          subtitle={
            editTarget
              ? tr("Update mentor account details, capacity, and status.", "Обновите данные, квоту и статус ментора.")
              : tr(
                  "Creates a first-class MENTOR account with an auto-generated password.",
                  "Создаёт аккаунт MENTOR с автоматически сгенерированным паролем.",
                )
          }
          onClose={() => {
            setShowAddModal(false);
            setEditTarget(null);
          }}
        >
          <form onSubmit={handleSaveMentor}>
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
                  placeholder="Alex"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Last Name", "Фамилия")}</label>
                <input
                  value={form.lastName}
                  onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                  placeholder="Rivera"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Email *", "Email *")}</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="mentor@wise.edu"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+1 617 555 0199"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Specialization", "Специализация")}</label>
                <input
                  value={form.specialization}
                  onChange={(e) => setForm((p) => ({ ...p, specialization: e.target.value }))}
                  placeholder={tr("e.g. STEM & Essays", "напр. STEM и эссе")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Region", "Регион")}</label>
                <input
                  value={form.region}
                  onChange={(e) => setForm((p) => ({ ...p, region: e.target.value }))}
                  placeholder="USA & Europe"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Student Capacity", "Квота студентов")}</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={form.capacity}
                  onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Account Status", "Статус аккаунта")}</label>
                <WiseSelect
                  value={form.status}
                  onChange={(val) => setForm((p) => ({ ...p, status: val }))}
                  options={[
                    { value: "PENDING", label: tr("Pending (awaiting activation)", "Ожидает активации") },
                    { value: "ACTIVE", label: tr("Active", "Активен") },
                    { value: "ON_LEAVE", label: tr("On Leave", "В отпуске") },
                    { value: "INACTIVE", label: tr("Inactive", "Неактивен") },
                  ]}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Bio / Notes", "О менторе")}</label>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                placeholder={tr("Background, mentoring focus, university expertise...", "Опыт, направления менторства...")}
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
                    ? tr("Save Changes", "Сохранить")
                    : tr("Create Mentor", "Создать ментора")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Assign Students to Mentor Modal */}
      {assignTarget && (
        <Modal
          title={tr(`Assign Students — ${assignTarget.name}`, `Назначить студентов — ${assignTarget.name}`)}
          subtitle={tr(
            "Select students to assign or reassign to this Mentor. Existing Curator assignments remain unchanged.",
            "Выберите студентов для назначения или переназначения этому ментору. Назначения кураторов сохраняются.",
          )}
          onClose={() => setAssignTarget(null)}
        >
          <form onSubmit={handleAssignSubmit}>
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

            {assignLoading ? (
              <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
                {tr("Loading active students...", "Загрузка студентов...")}
              </p>
            ) : (
              <div
                style={{
                  maxHeight: 280,
                  overflowY: "auto",
                  border: "1px solid var(--wise-border)",
                  borderRadius: 10,
                  padding: 8,
                  marginBottom: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                {activeStudents.map((stu) => {
                  const checked = selectedStudentIds.includes(stu.id);
                  const alreadyThisMentor = stu.mentorId === assignTarget.id;
                  return (
                    <label
                      key={stu.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "8px 10px",
                        borderRadius: 8,
                        background: checked ? "var(--wise-accent-soft)" : "var(--wise-surface-alt)",
                        cursor: alreadyThisMentor ? "default" : "pointer",
                        opacity: alreadyThisMentor ? 0.65 : 1,
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input
                          type="checkbox"
                          disabled={alreadyThisMentor}
                          checked={checked || alreadyThisMentor}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedStudentIds((prev) => [...prev, stu.id]);
                            } else {
                              setSelectedStudentIds((prev) =>
                                prev.filter((id) => id !== stu.id),
                              );
                            }
                          }}
                        />
                        <span>
                          <strong style={{ fontSize: 13, display: "block" }}>{stu.name}</strong>
                          <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                            {stu.email}
                            {stu.assignedMentor
                              ? ` · ${tr("Current mentor", "Текущий ментор")}: ${stu.assignedMentor.mentorName}`
                              : ""}
                          </span>
                        </span>
                      </span>
                      {alreadyThisMentor && (
                        <span className={`${styles.badge} ${styles.badgeSuccess}`}>
                          {tr("Assigned", "Назначен")}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}

            <div className={styles.formField}>
              <label>{tr("Reason (optional)", "Причина (опционально)")}</label>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder={tr("e.g. STEM mentorship track", "напр. Менторство по STEM")}
              />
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
                type="submit"
                className={styles.primaryButton}
                disabled={assignSubmitting || selectedStudentIds.length === 0}
              >
                {assignSubmitting
                  ? tr("Assigning...", "Назначение...")
                  : tr(`Assign (${selectedStudentIds.length})`, `Назначить (${selectedStudentIds.length})`)}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmStatusToggle && (
        <ConfirmDialog
          title={
            confirmStatusToggle.rawStatus === "PENDING" ||
            confirmStatusToggle.rawStatus === "INACTIVE"
              ? tr("Activate Mentor?", "Активировать ментора?")
              : tr("Deactivate Mentor?", "Деактивировать ментора?")
          }
          message={
            confirmStatusToggle.rawStatus === "PENDING" ||
            confirmStatusToggle.rawStatus === "INACTIVE"
              ? tr(
                  `Activate ${confirmStatusToggle.name} so they can sign in and be assigned students.`,
                  `Активировать ${confirmStatusToggle.name}, чтобы он мог входить и работать со студентами.`,
                )
              : tr(
                  `Deactivating ${confirmStatusToggle.name} revokes active sessions until reactivated.`,
                  `Деактивация ${confirmStatusToggle.name} отзовёт активные сессии до повторной активации.`,
                )
          }
          confirmLabel={
            confirmStatusToggle.rawStatus === "PENDING" ||
            confirmStatusToggle.rawStatus === "INACTIVE"
              ? tr("Activate", "Активировать")
              : tr("Deactivate", "Деактивировать")
          }
          danger={
            confirmStatusToggle.rawStatus !== "PENDING" &&
            confirmStatusToggle.rawStatus !== "INACTIVE"
          }
          onCancel={() => setConfirmStatusToggle(null)}
          onConfirm={handleConfirmStatusToggle}
        />
      )}

      {confirmArchive && (
        <ConfirmDialog
          title={tr("Archive Mentor?", "Архивировать ментора?")}
          message={tr(
            `Archiving ${confirmArchive.name} closes active mentor assignments and preserves full history. Student Curator assignments remain untouched.`,
            `Архивация ${confirmArchive.name} закроет активные менторские назначения с сохранением истории. Кураторы студентов не изменятся.`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
          danger
          onCancel={() => setConfirmArchive(null)}
          onConfirm={handleConfirmArchive}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={tr("Delete Mentor Permanently?", "Удалить ментора навсегда?")}
          message={tr(
            `Permanently delete ${confirmDelete.name}? Student accounts and progress will be preserved.`,
            `Удалить ${confirmDelete.name} навсегда? Аккаунты и прогресс студентов сохранятся.`,
          )}
          confirmLabel={tr("Delete Permanently", "Удалить навсегда")}
          danger
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      <CredentialsRevealModal
        credentials={createdCredentials}
        onClose={() => setCreatedCredentials(null)}
      />
    </div>
  );
}
