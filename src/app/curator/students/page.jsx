"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Search,
  Eye,
  AlertCircle,
  Clock3,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  UserPlus,
  Layers,
  CheckCircle2,
  KeyRound,
  Archive,
  Trash2,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import { settingsApi } from "../../../lib/services/settingsApi";
import StudentGroupsManager from "../../../components/students/StudentGroupsManager";
import CredentialsRevealModal from "../../../components/common/CredentialsRevealModal";
import GroupColorBadge from "../../../components/common/GroupColorBadge";
import FieldVisibilityBadge from "../../../components/common/FieldVisibilityBadge";
import StudentColorTagPicker, {
  StudentColorTagBadge,
} from "../../../components/common/StudentColorTagPicker";
import PresenceBadge from "../../../components/common/PresenceBadge";
import { RoadmapStatusBadge } from "../../../components/common/RoadmapBadge";
import TargetCountryPicker from "../../../components/common/TargetCountryPicker";
import WiseSelect from "../../../components/common/WiseSelect";
import { GROUP_COLOR_OPTIONS } from "../../../lib/groupColors";
import { toSafeExternalUrl } from "../../../lib/urlSafety";

const PAGE_LIMIT = 20;

const EMPTY_ONBOARD_FORM = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  parentPhone: "",
  colorTag: "",
  country: "",
  citizenshipInput: "",
  targetCountries: [],
  major: "",
  grade: "",
  graduationYear: String(new Date().getFullYear() + 1),
  programStartDate: "",
  programEndDate: "",
  admissionCycleId: "",
  groupId: "",
  roadmapUrl: "",
  initialNote: "",
};

export default function CuratorStudentsPage() {
  const { user } = useAuth();
  const { tr, lang } = useLanguage();
  const isRu = lang === "ru";

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [workload, setWorkload] = useState(null);
  const [page, setPage] = useState(1);

  const [cycleFilter, setCycleFilter] = useState("All");
  const [groupCategoryFilter, setGroupCategoryFilter] = useState("ALL");
  const [subgroupFilter, setSubgroupFilter] = useState("ALL");
  const [subgroupColorFilter, setSubgroupColorFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [archiveConfirm, setArchiveConfirm] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Reference data for onboarding
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [targetCountries, setTargetCountries] = useState([]);

  // Add Student onboarding modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(EMPTY_ONBOARD_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [createdCredentials, setCreatedCredentials] = useState(null);

  // Groups modal
  const [showGroupsModal, setShowGroupsModal] = useState(false);

  const loadAssigned = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    let active = true;
    settingsApi
      .getReference()
      .then((ref) => {
        if (!active) return;
        setCycles(ref?.cycles || []);
        setGroups(ref?.groups || []);
        setTargetCountries(ref?.targetCountries || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    let active = true;
    async function fetchAssigned() {
      try {
        const [studentsRes, workloadRes] = await Promise.all([
          curatorsApi.getMyStudents({ page, limit: PAGE_LIMIT }),
          curatorsApi.getMyWorkload(),
        ]);
        if (!active) return;
        setRows(studentsRes.data || []);
        setMeta(studentsRes.meta);
        setWorkload(workloadRes || null);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assigned students.", "Не удалось загрузить назначенных студентов."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchAssigned();
    return () => {
      active = false;
    };
  }, [page, reloadTick, tr]);

  const cycleNames = useMemo(
    () =>
      Array.from(
        new Set(rows.map((r) => r.student?.cycle).filter(Boolean)),
      ),
    [rows],
  );

  const groupCategoryMap = useMemo(() => {
    const map = {};
    for (const g of groups) {
      map[g.id] = g.category || "General";
      map[g.name] = g.category || "General";
    }
    return map;
  }, [groups]);

  const groupCategories = useMemo(
    () =>
      Array.from(
        new Set([
          "Honors",
          "General",
          "Summer Programs",
          ...groups.map((g) => g.category).filter(Boolean),
        ]),
      ),
    [groups],
  );

  const subgroups = useMemo(
    () => groups.filter((g) => Boolean(g.parentGroupId)),
    [groups],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const s = row.student;
      if (!s) return false;
      const matchesCycle =
        cycleFilter === "All" || s.cycle === cycleFilter;
      const studentGroupCat =
        s.groupCategory ||
        groupCategoryMap[s.groupId] ||
        groupCategoryMap[s.group] ||
        "";
      const matchesGroupCat =
        groupCategoryFilter === "ALL" || studentGroupCat === groupCategoryFilter;
      const matchesSubgroup =
        subgroupFilter === "ALL" ||
        (s.subgroups || []).some((sg) => sg.id === subgroupFilter);
      const matchesColor =
        subgroupColorFilter === "ALL" ||
        String(s.colorTag || "").toUpperCase() === subgroupColorFilter;
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.country || "").toLowerCase().includes(q) ||
        (s.major || "").toLowerCase().includes(q) ||
        (s.subgroups || []).some((sg) => sg.name.toLowerCase().includes(q));
      return (
        matchesCycle &&
        matchesGroupCat &&
        matchesSubgroup &&
        matchesColor &&
        matchesSearch
      );
    });
  }, [
    rows,
    cycleFilter,
    groupCategoryFilter,
    subgroupFilter,
    subgroupColorFilter,
    groupCategoryMap,
    search,
  ]);

  const primaryStudents = useMemo(
    () =>
      rows
        .filter((r) => r.student && r.assignmentRole === "PRIMARY")
        .map((r) => r.student),
    [rows],
  );

  const openAddModal = () => {
    setForm({
      ...EMPTY_ONBOARD_FORM,
      admissionCycleId: cycles[0]?.id || "",
    });
    setModalError("");
    setShowAddModal(true);
  };

  const handleOnboardStudent = async (e) => {
    e.preventDefault();
    const fullName = [form.firstName.trim(), form.lastName.trim()]
      .filter(Boolean)
      .join(" ");
    if (!fullName || !form.email.trim()) {
      setModalError(tr("First name, last name, and email are required.", "Укажите имя, фамилию и email студента."));
      return;
    }
    if (
      form.programStartDate &&
      form.programEndDate &&
      form.programEndDate < form.programStartDate
    ) {
      setModalError(
        tr(
          "Expected end date cannot be earlier than start date.",
          "Дата окончания не может быть раньше даты начала.",
        ),
      );
      return;
    }
    const trimmedRoadmap = form.roadmapUrl.trim();
    if (trimmedRoadmap && !toSafeExternalUrl(trimmedRoadmap)) {
      setModalError(
        tr(
          "Roadmap URL must be a valid http:// or https:// URL.",
          "Ссылка на Roadmap должна начинаться с http:// или https://.",
        ),
      );
      return;
    }
    const citizenships = form.citizenshipInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    setSubmitting(true);
    setModalError("");
    try {
      const res = await studentsApi.create({
        firstName: form.firstName,
        lastName: form.lastName,
        fullName,
        email: form.email,
        phone: form.phone,
        parentPhone: form.parentPhone.trim() || undefined,
        colorTag: form.colorTag || undefined,
        country: form.country,
        citizenships: citizenships.length ? citizenships : undefined,
        targetCountry: form.targetCountries?.[0] || undefined,
        targetCountries: form.targetCountries?.length ? form.targetCountries : undefined,
        major: form.major,
        grade: form.grade,
        graduationYear: form.graduationYear,
        programStartDate: form.programStartDate || undefined,
        programEndDate: form.programEndDate || undefined,
        admissionCycleId: form.admissionCycleId || undefined,
        groupId: form.groupId || undefined,
        roadmapUrl: trimmedRoadmap || undefined,
        initialNote: form.initialNote,
        autoGeneratePassword: true,
      });
      setShowAddModal(false);
      if (res.generatedCredentials) {
        setCreatedCredentials(res.generatedCredentials);
      }
      setNotice({
        type: "success",
        text: tr(
          `Student ${res.student?.name || fullName} created, activated, and assigned to you.`,
          `Студент ${res.student?.name || fullName} создан, активирован и закреплён за вами.`,
        ),
      });
      loadAssigned();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not create student.", "Не удалось добавить студента."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveConfirm) return;
    try {
      await studentsApi.archive(archiveConfirm.id);
      setNotice({
        type: "success",
        text: tr(
          `Student ${archiveConfirm.name} moved to Archive.`,
          `Студент ${archiveConfirm.name} перенесён в архив.`,
        ),
      });
      setArchiveConfirm(null);
      loadAssigned();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : tr("Could not archive student.", "Ошибка архивации."),
      });
      setArchiveConfirm(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      await studentsApi.delete(deleteConfirm.id);
      setNotice({
        type: "success",
        text: tr(
          `Student ${deleteConfirm.name} permanently deleted.`,
          `Студент ${deleteConfirm.name} удалён навсегда.`,
        ),
      });
      setDeleteConfirm(null);
      loadAssigned();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : tr("Could not delete student.", "Ошибка удаления."),
      });
      setDeleteConfirm(null);
    }
  };

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("ASSIGNED ROSTER", "МОЯ ГРУППА СТУДЕНТОВ")}
          </div>
          <h1>{tr("My Students", "Мои студенты")}</h1>
          <p>
            {tr(
              `Viewing students actively assigned to ${user?.fullName || "you"}. You can onboard new students directly into your PRIMARY roster or organize cohorts into groups.`,
              `Отображаются студенты, закреплённые за ${user?.fullName || "вами"}. Вы можете добавлять новых студентов напрямую в ваш PRIMARY список и управлять группами.`,
            )}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={openAddModal}
          >
            <UserPlus size={15} />
            {tr("Add Student", "Добавить студента")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowGroupsModal(true)}
          >
            <Layers size={15} />
            {tr("Manage Groups", "Группы")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={loadAssigned}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {tr("Refresh", "Обновить")}
          </button>
        </div>
      </section>

      {notice && (
        <div
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            background: notice.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            border: `1px solid ${notice.type === "error" ? "var(--wise-danger-border)" : "var(--wise-success-border)"}`,
            color: notice.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} />
          <span>{notice.text}</span>
        </div>
      )}

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Assigned", "Всего студентов")}</span>
            <strong>{meta.total}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Reviews", "На проверке")}</span>
            <strong>{workload?.pendingReviewsCount ?? 0}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue Assignments", "Просроченные задания")}</span>
            <strong>{workload?.overdueAssignmentsCount ?? 0}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            <WiseSelect
              ariaLabel={tr("Filter by group category", "Категория группы")}
              value={groupCategoryFilter}
              onChange={setGroupCategoryFilter}
              options={[
                { value: "ALL", label: tr("All Categories", "Все категории") },
                ...groupCategories.map((c) => ({ value: c, label: c })),
              ]}
              style={{ minWidth: 155 }}
            />

            {subgroups.length > 0 && (
              <WiseSelect
                ariaLabel={tr("Filter by subgroup", "Подгруппа")}
                value={subgroupFilter}
                onChange={setSubgroupFilter}
                options={[
                  { value: "ALL", label: tr("All Subgroups", "Все подгруппы") },
                  ...subgroups.map((sg) => ({ value: sg.id, label: sg.name })),
                ]}
                style={{ minWidth: 150 }}
              />
            )}

            <WiseSelect
              ariaLabel={tr("Filter by color tag", "Фильтр по цвету")}
              value={subgroupColorFilter}
              onChange={setSubgroupColorFilter}
              options={[
                { value: "ALL", label: tr("All Colors", "Все цвета") },
                ...GROUP_COLOR_OPTIONS.map((c) => ({
                  value: c.key,
                  label: isRu ? c.ru : c.en,
                })),
              ]}
              style={{ minWidth: 135 }}
            />

            {cycleNames.length > 0 && (
              <WiseSelect
                ariaLabel={tr("Filter by admission cycle", "Фильтр по циклу")}
                value={cycleFilter}
                onChange={setCycleFilter}
                options={[
                  { value: "All", label: tr("All Cycles", "Все циклы") },
                  ...cycleNames.map((c) => ({ value: c, label: c })),
                ]}
                style={{ minWidth: 150 }}
              />
            )}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder={tr("Search name, country, major...", "Поиск по имени, стране, специальности...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div className={styles.emptyState}>
            <ShieldAlert size={30} />
            <h3>{tr("Could not load assigned students", "Ошибка загрузки студентов")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={loadAssigned}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : loading ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("Loading assigned students...", "Загрузка назначенных студентов...")}</h3>
          </div>
        ) : filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("No assigned students found", "Назначенные студенты не найдены")}</h3>
            <p>
              {meta.total === 0
                ? tr("No students have been assigned to your roster yet. Click Add Student to onboard your first student.", "За вами пока не закреплено ни одного студента. Нажмите «Добавить студента», чтобы начать.")
                : tr("Adjust your search query or filters.", "Измените поисковый запрос или фильтры.")}
            </p>
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Country", "Страна")}</th>
                    <th>{tr("Major & Cycle", "Специальность и цикл")}</th>
                    <th>{tr("Assigned Mentor", "Ментор")}</th>
                    <th>{tr("Progress", "Прогресс")}</th>
                    <th>{tr("Presence", "Присутствие")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const stu = row.student;
                    return (
                      <tr key={row.assignmentId}>
                        <td>
                          <div className={styles.personCell}>
                            <div className={styles.avatarSm}>{stu.initials}</div>
                            <div className={styles.personMeta}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                <Link
                                  href={`/curator/students/${stu.id}`}
                                  style={{
                                    color: "var(--wise-navy)",
                                    fontWeight: 650,
                                    textDecoration: "none",
                                  }}
                                >
                                  {stu.name}
                                </Link>
                                <StudentColorTagBadge colorTag={stu.colorTag} compact />
                              </div>
                              <span>{stu.email}</span>
                              {stu.subgroups?.length > 0 && (
                                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                                  {stu.subgroups.map((sg) => (
                                    <GroupColorBadge
                                      key={sg.id}
                                      name={sg.name}
                                      color={sg.color}
                                      parentName={sg.parentGroupName}
                                      compact
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          {stu.targetCountries?.length > 0
                            ? stu.targetCountries.join(", ")
                            : stu.targetCountry || stu.country || "—"}
                        </td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{stu.major || tr("Undecided", "Не указана")}</strong>
                            <span>{stu.cycle || "—"}</span>
                          </div>
                        </td>
                        <td>
                          {stu.assignedMentor?.mentorName ? (
                            <span
                              className={`${styles.badge} ${styles.badgePurple}`}
                              style={{ fontWeight: 600 }}
                            >
                              {stu.assignedMentor.mentorName}
                            </span>
                          ) : (
                            <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                              {tr("Not assigned", "Не назначен")}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className={styles.progressMiniWrap}>
                            <div className={styles.progressMiniTrack}>
                              <div
                                className={styles.progressMiniFill}
                                style={{ width: `${stu.progress}%` }}
                              />
                            </div>
                            <span className={styles.progressMiniLabel}>
                              {stu.progress}%
                            </span>
                          </div>
                        </td>
                        <td>
                          <PresenceBadge
                            presence={stu.presence}
                            lastSeenAt={stu.lastSeenAt}
                            compact
                          />
                        </td>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                            <StatusBadge value={stu.status} />
                            <RoadmapStatusBadge
                              roadmapUrl={stu.roadmapUrl}
                              showAction
                              compact
                            />
                          </div>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                            <Link
                              href={`/curator/students/${stu.id}`}
                              className={styles.smallButton}
                            >
                              <Eye size={13} />
                              {tr("Open Profile", "Профиль")}
                            </Link>
                            {row.assignmentRole === "PRIMARY" && (
                              <>
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                  title={tr("Archive student", "В архив")}
                                  onClick={() => setArchiveConfirm(stu)}
                                >
                                  <Archive size={14} />
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                                  title={tr("Delete student permanently", "Удалить навсегда")}
                                  onClick={() => setDeleteConfirm(stu)}
                                >
                                  <Trash2 size={14} />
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

            {meta.totalPages > 1 && (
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
                    `Page ${meta.page} of ${meta.totalPages} (${meta.total} total)`,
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
            )}
          </>
        )}
      </section>

      {/* Curator Student Onboarding Modal */}
      {showAddModal && (
      <Modal
        onClose={() => setShowAddModal(false)}
        title={tr("Onboard New Student", "Добавить нового студента")}
        subtitle={tr(
          "The student will be automatically assigned to you as PRIMARY curator with an auto-generated 8-char password ready for login.",
          "Студент будет закреплён за вами как PRIMARY куратором, а 8-символьный пароль для входа сгенерируется автоматически.",
        )}
        maxWidth={680}
      >
        <form onSubmit={handleOnboardStudent} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {modalError && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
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
            <div className={styles.formGroup}>
              <label>{tr("First Name *", "Имя *")}</label>
              <input
                type="text"
                required
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                placeholder={tr("e.g., Amina", "Напр., Амина")}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Last Name *", "Фамилия *")}</label>
              <input
                type="text"
                required
                value={form.lastName}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                placeholder={tr("e.g., Nurlan", "Напр., Нурлан")}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Email Address *", "Email *")}</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="student@example.com"
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Phone", "Телефон")}</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+7 700 000 0000"
              />
            </div>

            <div className={styles.formGroup}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Parent / Guardian Phone", "Телефон родителя / опекуна")}</span>
                <FieldVisibilityBadge
                  visibility="staff_only"
                  compact
                />
              </label>
              <input
                type="text"
                value={form.parentPhone}
                onChange={(e) => setForm((f) => ({ ...f, parentPhone: e.target.value }))}
                placeholder="+7 700 111 2222"
              />
            </div>

            <div className={styles.formGroup} style={{ gridColumn: "1 / -1" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Student Color Tag", "Цветовая метка ученика")}</span>
                <FieldVisibilityBadge visibility="staff_only" compact />
              </label>
              <StudentColorTagPicker
                value={form.colorTag || ""}
                onChange={(colorKey) =>
                  setForm((f) => ({ ...f, colorTag: colorKey || "" }))
                }
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Current Country", "Страна проживания")}</label>
              <input
                type="text"
                value={form.country}
                onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                placeholder={tr("Kazakhstan", "Казахстан")}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Citizenship / Nationality", "Гражданство")}</label>
              <input
                type="text"
                value={form.citizenshipInput}
                onChange={(e) => setForm((f) => ({ ...f, citizenshipInput: e.target.value }))}
                placeholder={tr("e.g. Kazakhstan, Kyrgyzstan", "напр. Казахстан, Кыргызстан")}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Target Countries", "Целевые страны поступления")}</label>
              <TargetCountryPicker
                values={form.targetCountries}
                extraCountries={targetCountries}
                onChange={(vals) => setForm((f) => ({ ...f, targetCountries: vals }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Intended Major", "Специальность")}</label>
              <input
                type="text"
                value={form.major}
                onChange={(e) => setForm((f) => ({ ...f, major: e.target.value }))}
                placeholder={tr("Computer Science", "Computer Science")}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Grade / Year", "Класс / Курс")}</label>
              <input
                type="text"
                value={form.grade}
                onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value }))}
                placeholder={tr("11th Grade", "11 класс")}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Graduation Year", "Год выпуска")}</label>
              <input
                type="number"
                min={2024}
                max={2035}
                value={form.graduationYear}
                onChange={(e) => setForm((f) => ({ ...f, graduationYear: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Program Start Date", "Дата начала обучения")}</label>
              <input
                type="date"
                value={form.programStartDate}
                onChange={(e) => setForm((f) => ({ ...f, programStartDate: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Expected End Date", "Ожидаемая дата окончания")}</label>
              <input
                type="date"
                value={form.programEndDate}
                onChange={(e) => setForm((f) => ({ ...f, programEndDate: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Admission Cycle", "Цикл поступления")}</label>
              <WiseSelect
                value={form.admissionCycleId}
                onChange={(val) => setForm((f) => ({ ...f, admissionCycleId: val }))}
                options={[
                  { value: "", label: tr("Select cycle", "Выберите цикл") },
                  ...cycles.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Student Group (optional)", "Группа (опционально)")}</label>
              <WiseSelect
                value={form.groupId}
                onChange={(val) => setForm((f) => ({ ...f, groupId: val }))}
                options={[
                  { value: "", label: tr("None", "Без группы") },
                  ...groups.map((g) => ({ value: g.id, label: g.name })),
                ]}
              />
            </div>
          </div>

          <div className={styles.formGroup}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span>{tr("Roadmap URL (optional)", "Ссылка на Roadmap (опционально)")}</span>
              <FieldVisibilityBadge visibility="student_visible" compact />
            </label>
            <input
              type="text"
              inputMode="url"
              value={form.roadmapUrl}
              onChange={(e) => setForm((f) => ({ ...f, roadmapUrl: e.target.value }))}
              placeholder="https://docs.google.com/... or https://notion.so/..."
            />
          </div>

          <div className={styles.formGroup}>
            <label>{tr("Initial Internal Note (optional)", "Стартовая заметка куратора (опционально)")}</label>
            <textarea
              rows={2}
              value={form.initialNote}
              onChange={(e) => setForm((f) => ({ ...f, initialNote: e.target.value }))}
              placeholder={tr("Initial goals, parent context, or timeline notes...", "Первичные цели, заметки...")}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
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
                "An 8-character password is generated automatically — you can copy or screenshot the credentials right after creation.",
                "8-символьный пароль сгенерируется автоматически — после создания откроется окно с логином и паролем для копирования или скриншота.",
              )}
            </span>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setShowAddModal(false)}
              disabled={submitting}
            >
              {tr("Cancel", "Отмена")}
            </button>
            <button type="submit" className={styles.primaryButton} disabled={submitting}>
              <UserPlus size={15} />
              {submitting
                ? tr("Creating...", "Создаём...")
                : tr("Create & Assign Student", "Создать и закрепить")}
            </button>
          </div>
        </form>
      </Modal>
      )}

      {archiveConfirm && (
        <ConfirmDialog
          title={tr("Archive Student?", "Архивировать студента?")}
          message={tr(
            `Archiving ${archiveConfirm.name} moves them to your Archive where you can restore or delete them later.`,
            `Студент ${archiveConfirm.name} будет перенесён в архив, где его можно будет восстановить или удалить.`,
          )}
          confirmLabel={tr("Archive", "В архив")}
          danger
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={handleConfirmArchive}
        />
      )}

      {deleteConfirm && (
        <ConfirmDialog
          title={tr("Delete Student Permanently?", "Удалить студента навсегда?")}
          message={tr(
            `Permanently deleting ${deleteConfirm.name} (${deleteConfirm.email}) will remove their account and all records. This cannot be undone.`,
            `Удаление ${deleteConfirm.name} (${deleteConfirm.email}) навсегда сотрёт аккаунт и все данные студента. Это действие нельзя отменить.`,
          )}
          confirmLabel={tr("Delete Permanently", "Удалить навсегда")}
          danger
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      <CredentialsRevealModal
        credentials={createdCredentials}
        onClose={() => setCreatedCredentials(null)}
      />

      <StudentGroupsManager
        open={showGroupsModal}
        onClose={() => setShowGroupsModal(false)}
        students={primaryStudents}
        onChanged={loadAssigned}
      />
    </div>
  );
}
