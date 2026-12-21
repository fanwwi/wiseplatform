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
  Layers,
  UserPlus,
  CheckCircle2,
  Archive,
  Trash2,
  KeyRound,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { mentorsApi } from "../../../lib/services/mentorsApi";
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

export default function MentorStudentsPage() {
  const { user } = useAuth();
  const { tr, lang } = useLanguage();
  const isRu = lang === "ru";

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [workload, setWorkload] = useState(null);
  const [page, setPage] = useState(1);

  const [cycleFilter, setCycleFilter] = useState("All");
  const [subgroupFilter, setSubgroupFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [targetCountries, setTargetCountries] = useState([]);
  const [showGroupsModal, setShowGroupsModal] = useState(false);

  // Add Student onboarding modal + archive/delete confirms
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(EMPTY_ONBOARD_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [archiveConfirm, setArchiveConfirm] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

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
          `Student ${res.student?.name || fullName} created, activated, and assigned to your Mentor roster.`,
          `Студент ${res.student?.name || fullName} создан, активирован и закреплён за вами как за ментором.`,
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

  useEffect(() => {
    let active = true;
    async function fetchAssigned() {
      try {
        const [studentsRes, workloadRes] = await Promise.all([
          mentorsApi.getMyStudents({ page, limit: PAGE_LIMIT }),
          mentorsApi.getMyWorkload(),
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
    () => Array.from(new Set(rows.map((r) => r.student?.cycle).filter(Boolean))),
    [rows],
  );
  const subgroups = useMemo(
    () => groups.filter((g) => Boolean(g.parentGroupId)),
    [groups],
  );

  const assignedStudents = useMemo(
    () => rows.map((r) => r.student).filter(Boolean),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const s = row.student;
      if (!s) return false;
      const matchesCycle = cycleFilter === "All" || s.cycle === cycleFilter;
      const matchesSubgroup =
        subgroupFilter === "ALL" ||
        (s.subgroups || []).some((sg) => sg.id === subgroupFilter);
      const matchesColor =
        colorFilter === "ALL" ||
        String(s.colorTag || "").toUpperCase() === colorFilter;
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.country || "").toLowerCase().includes(q) ||
        (s.major || "").toLowerCase().includes(q);
      return matchesCycle && matchesSubgroup && matchesColor && matchesSearch;
    });
  }, [rows, cycleFilter, subgroupFilter, colorFilter, search]);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTOR ROSTER", "МОИ СТУДЕНТЫ (МЕНТОР)")}
          </div>
          <h1>{tr("My Students", "Мои студенты")}</h1>
          <p>
            {tr(
              `Viewing students actively assigned to ${user?.fullName || "you"} as Mentor.`,
              `Отображаются студенты, закреплённые за ${user?.fullName || "вами"} как за ментором.`,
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
              value={colorFilter}
              onChange={setColorFilter}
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
                ? tr("No students have been assigned to you yet.", "За вами пока не закреплено ни одного студента.")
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
                    <th>{tr("Assigned Curator", "Куратор")}</th>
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
                                  href={`/mentor/students/${stu.id}`}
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
                          {stu.primaryCurator?.curatorName ? (
                            <span
                              className={`${styles.badge} ${styles.badgeBlue}`}
                              style={{ fontWeight: 600 }}
                            >
                              {stu.primaryCurator.curatorName}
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
                              href={`/mentor/students/${stu.id}`}
                              className={styles.smallButton}
                            >
                              <Eye size={13} />
                              {tr("Open Profile", "Профиль")}
                            </Link>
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {meta.totalPages > 1 && (
              <div className={styles.paginationBar}>
                <span className={styles.paginationRange}>
                  {tr(`Page ${meta.page} of ${meta.totalPages}`, `Стр. ${meta.page} из ${meta.totalPages}`)}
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
              </div>
            )}
          </>
        )}
      </section>

      {showAddModal && (
        <Modal
          onClose={() => setShowAddModal(false)}
          title={tr("Onboard New Student", "Добавить нового студента")}
          subtitle={tr(
            "The student will be automatically assigned to you as Mentor with an auto-generated password ready for login.",
            "Студент будет закреплён за вами как за ментором, а пароль для входа сгенерируется автоматически.",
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
              <div className={styles.formField}>
                <label>{tr("First Name *", "Имя *")}</label>
                <input
                  type="text"
                  required
                  value={form.firstName}
                  onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                  placeholder={tr("e.g., Amina", "Напр., Амина")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Last Name *", "Фамилия *")}</label>
                <input
                  type="text"
                  required
                  value={form.lastName}
                  onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                  placeholder={tr("e.g., Nurlan", "Напр., Нурлан")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Email *", "Email *")}</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="student@wise.edu"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+996 700 000 000"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Country", "Страна")}</label>
                <input
                  type="text"
                  value={form.country}
                  onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                  placeholder="Kyrgyzstan"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Intended Major", "Специальность")}</label>
                <input
                  type="text"
                  value={form.major}
                  onChange={(e) => setForm((f) => ({ ...f, major: e.target.value }))}
                  placeholder="Computer Science"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Admission Cycle", "Цикл поступления")}</label>
                <WiseSelect
                  value={form.admissionCycleId}
                  onChange={(val) => setForm((f) => ({ ...f, admissionCycleId: val }))}
                  options={[
                    { value: "", label: tr("None", "Не выбран") },
                    ...cycles.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Student Color Tag", "Цветовая метка")}</label>
                <StudentColorTagPicker
                  value={form.colorTag}
                  onChange={(val) => setForm((f) => ({ ...f, colorTag: val || "" }))}
                  compact
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Target Countries", "Целевые страны")}</label>
              <TargetCountryPicker
                value={form.targetCountries}
                onChange={(vals) => setForm((f) => ({ ...f, targetCountries: vals }))}
                availableCountries={targetCountries}
              />
            </div>

            <div className={styles.formField}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span>{tr("Roadmap URL (optional)", "Ссылка на Roadmap (опционально)")}</span>
                <FieldVisibilityBadge visibility="student_visible" compact />
              </label>
              <input
                type="url"
                value={form.roadmapUrl}
                onChange={(e) => setForm((f) => ({ ...f, roadmapUrl: e.target.value }))}
                placeholder="https://docs.google.com/..."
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
                  "Login email & an 8-char password will appear right after creation so you can share them securely.",
                  "Логин и 8-символьный пароль появятся сразу после создания.",
                )}
              </span>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAddModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={submitting}>
                <UserPlus size={15} />
                {submitting ? tr("Creating...", "Создание...") : tr("Create Student", "Создать студента")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {archiveConfirm && (
        <ConfirmDialog
          title={tr("Archive Student?", "Архивировать студента?")}
          message={tr(
            `Archiving ${archiveConfirm.name} will revoke active sessions while preserving all historical records.`,
            `Архивация ${archiveConfirm.name} отзовёт активные сессии, сохранив все исторические данные.`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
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
            `Удаление ${deleteConfirm.name} (${deleteConfirm.email}) навсегда удалит аккаунт и все записи. Это действие нельзя отменить.`,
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
        students={assignedStudents}
        onChanged={loadAssigned}
      />
    </div>
  );
}
