"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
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
  UserCog,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCcw,
  Layers,
  X,
  Trash2,
  KeyRound,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import { studentsApi } from "../../../lib/services/studentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { mapUiStatusToStudentEnum } from "../../../lib/apiMappers";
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

const DEFAULT_PAGE_LIMIT = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50];

function getVisiblePageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set([1, totalPages, currentPage]);
  if (currentPage - 1 >= 1) pages.add(currentPage - 1);
  if (currentPage + 1 <= totalPages) pages.add(currentPage + 1);
  if (currentPage <= 3) {
    pages.add(2);
    pages.add(3);
    pages.add(4);
  }
  if (currentPage >= totalPages - 2) {
    pages.add(totalPages - 3);
    pages.add(totalPages - 2);
    pages.add(totalPages - 1);
  }

  const sorted = Array.from(pages)
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);

  const result = [];
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      result.push("ellipsis");
    }
    result.push(sorted[i]);
  }
  return result;
}

const emptyStudentForm = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  parentPhone: "",
  colorTag: "",
  country: "Kyrgyzstan",
  city: "",
  citizenshipInput: "",
  targetCountries: [],
  major: "",
  grade: "Grade 11",
  graduationYear: "2027",
  programStartDate: "",
  programEndDate: "",
  admissionCycleId: "",
  groupId: "",
  primaryCuratorId: "",
  roadmapUrl: "",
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
  const pageParam = Number(searchParams.get("page"));
  const initialPage = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const { tr, translateStatus, lang } = useLanguage();
  const isRu = lang === "ru";

  // Query state
  const [statusFilter, setStatusFilter] = useState(
    statusParam === "Active" || statusParam === "Archived"
      ? statusParam
      : "All",
  );
  const [curatorFilter, setCuratorFilter] = useState(
    curatorParam === "unassigned" ? "unassigned" : "all",
  );
  const [mentorFilter, setMentorFilter] = useState("all");
  const [groupCategoryFilter, setGroupCategoryFilter] = useState("all");
  const [mainGroupFilter, setMainGroupFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [subgroupColorFilter, setSubgroupColorFilter] = useState("all");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState("desc");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(initialPage);
  const [limit, setLimit] = useState(DEFAULT_PAGE_LIMIT);

  // Live API data state
  const [students, setStudents] = useState([]);
  const [meta, setMeta] = useState({
    page: initialPage,
    limit: DEFAULT_PAGE_LIMIT,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [counts, setCounts] = useState({ total: 0, active: 0, archived: 0, unassigned: 0 });
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);
  const [targetCountries, setTargetCountries] = useState([]);

  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null); // { type: 'success'|'warning'|'error', text }
  const [reloadTick, setReloadTick] = useState(0);
  const [refTick, setRefTick] = useState(0);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(emptyStudentForm);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  const [assignModalStudent, setAssignModalStudent] = useState(null);
  const [selectedPrimaryId, setSelectedPrimaryId] = useState("");
  const [assignReason, setAssignReason] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  const [assignMentorStudent, setAssignMentorStudent] = useState(null);
  const [selectedMentorId, setSelectedMentorId] = useState("");
  const [mentorAssignReason, setMentorAssignReason] = useState("");
  const [mentorAssignBusy, setMentorAssignBusy] = useState(false);

  const [archiveConfirm, setArchiveConfirm] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [showGroupsModal, setShowGroupsModal] = useState(false);

  // Debounce search input without resetting page on initial mount
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = setTimeout(() => {
      setLoading(true);
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  // Auto-dismiss transient feedback banner
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 6500);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    let active = true;
    async function fetchRefsAndCounts() {
      const [curatorsResult, mentorsResult, settingsResult, allRes, activeRes, archivedRes, unassignedRes] =
        await Promise.allSettled([
          curatorsApi.list({ limit: 100, includeArchived: false }),
          mentorsApi.list({ limit: 100, includeArchived: false }),
          studentsApi.getSettingsReference(),
          studentsApi.list({ page: 1, limit: 1, includeArchived: true }),
          studentsApi.list({ page: 1, limit: 1, status: "ACTIVE" }),
          studentsApi.list({ page: 1, limit: 1, status: "ARCHIVED", includeArchived: true }),
          studentsApi.list({ page: 1, limit: 1, status: "ACTIVE", unassignedOnly: true }),
        ]);
      if (!active) return;
      if (curatorsResult.status === "fulfilled") {
        setCurators(curatorsResult.value.data || []);
      }
      if (mentorsResult.status === "fulfilled") {
        setMentors(mentorsResult.value.data || []);
      }
      if (settingsResult.status === "fulfilled") {
        setCycles(settingsResult.value?.cycles || []);
        setGroups(settingsResult.value?.groups || []);
        setTargetCountries(settingsResult.value?.targetCountries || []);
      }
      if (
        allRes.status === "fulfilled" &&
        activeRes.status === "fulfilled" &&
        archivedRes.status === "fulfilled" &&
        unassignedRes.status === "fulfilled"
      ) {
        setCounts({
          total: allRes.value.meta.total,
          active: activeRes.value.meta.total,
          archived: archivedRes.value.meta.total,
          unassigned: unassignedRes.value.meta.total,
        });
      }
    }
    void fetchRefsAndCounts();
    return () => {
      active = false;
    };
  }, [refTick]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function fetchStudents() {
      const includeArchived = statusFilter === "All" || statusFilter === "Archived";
      const statusEnum = mapUiStatusToStudentEnum(statusFilter);
      try {
        const res = await studentsApi.list(
          {
            page,
            limit,
            includeArchived,
            status: statusEnum,
            search: debouncedSearch || undefined,
            curatorId:
              curatorFilter !== "all" && curatorFilter !== "unassigned"
                ? curatorFilter
                : undefined,
            unassignedOnly: curatorFilter === "unassigned" ? true : undefined,
            mentorId:
              mentorFilter !== "all" && mentorFilter !== "unassigned"
                ? mentorFilter
                : undefined,
            unassignedMentorOnly: mentorFilter === "unassigned" ? true : undefined,
            groupCategory:
              groupCategoryFilter !== "all" ? groupCategoryFilter : undefined,
            mainGroupId: mainGroupFilter !== "all" ? mainGroupFilter : undefined,
            subgroupId: groupFilter !== "all" ? groupFilter : undefined,
            colorTag:
              subgroupColorFilter !== "all" ? subgroupColorFilter : undefined,
            sortBy,
            sortOrder,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;

        // Recover gracefully if requested page exceeds backend totalPages
        // (e.g. after archiving the last record on the final page or visiting an out-of-range page).
        if (res.meta.total > 0 && res.data.length === 0 && page > res.meta.totalPages) {
          setPage(res.meta.totalPages);
          return;
        }

        setStudents(res.data);
        setMeta(res.meta);
        setError("");
        setHasLoadedOnce(true);
        setLoading(false);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load students.", "Не удалось загрузить список студентов."),
        );
        setHasLoadedOnce(true);
        setLoading(false);
      }
    }
    void fetchStudents();
    return () => {
      active = false;
      controller.abort();
    };
  }, [page, limit, statusFilter, debouncedSearch, curatorFilter, mentorFilter, groupCategoryFilter, mainGroupFilter, groupFilter, subgroupColorFilter, sortBy, sortOrder, reloadTick, tr]);

  const goToPage = useCallback(
    (nextPage) => {
      const clamped = Math.max(1, Math.min(meta.totalPages, nextPage));
      if (clamped === page) return;
      setLoading(true);
      setPage(clamped);
    },
    [meta.totalPages, page],
  );

  const loadStudents = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  function refreshAll() {
    setLoading(true);
    setReloadTick((t) => t + 1);
    setRefTick((t) => t + 1);
  }

  function openAddModal() {
    setModalError("");
    setForm({
      ...emptyStudentForm,
      admissionCycleId: cycles[0]?.id || "",
      groupId: groups[0]?.id || "",
    });
    setShowAddModal(true);
  }

  async function handleAddSubmit(e) {
    e.preventDefault();
    const fullName = [form.firstName.trim(), form.lastName.trim()]
      .filter(Boolean)
      .join(" ");
    if (!fullName || !form.email.trim()) return;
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
      const result = await studentsApi.create({
        ...form,
        fullName,
        targetCountry: form.targetCountries?.[0] || undefined,
        targetCountries: form.targetCountries?.length ? form.targetCountries : undefined,
        parentPhone: form.parentPhone.trim() || undefined,
        colorTag: form.colorTag || undefined,
        roadmapUrl: trimmedRoadmap || undefined,
        citizenships: citizenships.length ? citizenships : undefined,
        programStartDate: form.programStartDate || undefined,
        programEndDate: form.programEndDate || undefined,
        autoGeneratePassword: true,
      });
      setShowAddModal(false);
      setForm(emptyStudentForm);

      if (result.generatedCredentials) {
        setCreatedCredentials(result.generatedCredentials);
      }
      setFeedback({
        type: "success",
        text: tr(
          `Student ${result.student.name} created and activated immediately.`,
          `Студент ${result.student.name} создан и сразу активирован.`,
        ),
      });
      if (sortBy === "createdAt" && sortOrder === "desc" && page !== 1) {
        setPage(1);
      }
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not create student.", "Не удалось создать студента."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  function openAssignModal(student) {
    setModalError("");
    setAssignModalStudent(student);
    setSelectedPrimaryId(student.curatorId || "");
    setAssignReason("");
  }

  function openAssignMentorModal(student) {
    setModalError("");
    setAssignMentorStudent(student);
    setSelectedMentorId(student.mentorId || "");
    setMentorAssignReason("");
  }

  async function handleSaveMentorAssignment(e) {
    e.preventDefault();
    if (!assignMentorStudent) return;
    setMentorAssignBusy(true);
    setModalError("");
    try {
      if (!selectedMentorId) {
        await studentsApi.removeMentor(
          assignMentorStudent.id,
          mentorAssignReason || "Removed by Admin",
        );
        setFeedback({
          type: "success",
          text: tr(
            `Mentor removed from ${assignMentorStudent.name}.`,
            `Ментор откреплён от ${assignMentorStudent.name}.`,
          ),
        });
      } else {
        await studentsApi.assignMentor(assignMentorStudent.id, {
          mentorId: selectedMentorId,
          reason: mentorAssignReason || undefined,
        });
        setFeedback({
          type: "success",
          text: tr(
            `Mentor updated for ${assignMentorStudent.name}. Curator assignment preserved.`,
            `Ментор обновлён для ${assignMentorStudent.name}. Назначение куратора сохранено.`,
          ),
        });
      }
      setAssignMentorStudent(null);
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not update mentor assignment.", "Не удалось обновить назначение ментора."),
      );
    } finally {
      setMentorAssignBusy(false);
    }
  }

  async function handlePrimaryAssignSubmit(e) {
    e.preventDefault();
    if (!assignModalStudent) return;
    if (!selectedPrimaryId && !assignModalStudent.curatorId) {
      setModalError(
        tr("Please choose a Curator.", "Выберите куратора."),
      );
      return;
    }
    setAssignBusy(true);
    setModalError("");
    try {
      if (!selectedPrimaryId) {
        await studentsApi.removePrimaryCurator(
          assignModalStudent.id,
          assignReason || "Removed by Admin",
        );
        setFeedback({
          type: "success",
          text: tr(
            `Curator removed from ${assignModalStudent.name}. Mentor assignment preserved.`,
            `Куратор откреплён от ${assignModalStudent.name}. Назначение ментора сохранено.`,
          ),
        });
      } else {
        await studentsApi.assignPrimaryCurator(assignModalStudent.id, {
          curatorId: selectedPrimaryId,
          reason: assignReason,
        });
        setFeedback({
          type: "success",
          text: tr(
            `Curator updated for ${assignModalStudent.name}. Mentor assignment preserved.`,
            `Куратор обновлён для ${assignModalStudent.name}. Назначение ментора сохранено.`,
          ),
        });
      }
      setAssignModalStudent(null);
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to update Curator.", "Не удалось обновить назначение куратора."),
      );
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleViewCredentials(student) {
    try {
      const creds = await studentsApi.getCredentials(student.id);
      if (!creds?.password) {
        setFeedback({
          type: "warning",
          text: tr(
            `No stored auto-generated password for ${student.name} (legacy or custom-activated account).`,
            `Для ${student.name} нет сохранённого автопароля (аккаунт был создан ранее).`,
          ),
        });
        return;
      }
      setCreatedCredentials({
        email: creds.email,
        password: creds.password,
        fullName: creds.fullName,
        role: "STUDENT",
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

  async function handleConfirmArchive() {
    if (!archiveConfirm) return;
    try {
      await studentsApi.archive(archiveConfirm.id);
      setFeedback({
        type: "success",
        text: tr(
          `Student ${archiveConfirm.name} archived.`,
          `Студент ${archiveConfirm.name} перенесён в архив.`,
        ),
      });
      setArchiveConfirm(null);
      refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not archive student.", "Не удалось архивировать студента."),
      });
      setArchiveConfirm(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteConfirm) return;
    try {
      await studentsApi.delete(deleteConfirm.id);
      setFeedback({
        type: "success",
        text: tr(
          `Student ${deleteConfirm.name} permanently deleted.`,
          `Студент ${deleteConfirm.name} удалён безвозвратно.`,
        ),
      });
      setDeleteConfirm(null);
      refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not delete student.", "Не удалось удалить студента."),
      });
      setDeleteConfirm(null);
    }
  }

  async function handleRestoreStudent(student) {
    try {
      await studentsApi.restore(student.id);
      setFeedback({
        type: "success",
        text: tr(
          `Student ${student.name} restored to Active.`,
          `Студент ${student.name} восстановлен в статус Активный.`,
        ),
      });
      refreshAll();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not restore student.", "Не удалось восстановить студента."),
      });
    }
  }

  const activeCurators = curators.filter(
    (c) => c.rawStatus === "ACTIVE" && !c.isArchived,
  );

  const groupCategories = Array.from(
    new Set([
      "Honors",
      "General",
      "Summer Programs",
      ...groups.map((g) => g.category).filter(Boolean),
    ]),
  );

  const mainGroups = groups.filter((g) => !g.parentGroupId);
  const subgroupsForSelect = groups.filter((g) => {
    if (!g.parentGroupId) return false;
    if (mainGroupFilter !== "all" && g.parentGroupId !== mainGroupFilter) return false;
    if (groupCategoryFilter !== "all" && (g.category || "General") !== groupCategoryFilter) {
      return false;
    }
    return true;
  });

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
              "Manage enrolled applicants, open 360° student profiles, assign curators, and view generated credentials.",
              "Управляйте поступающими, открывайте полные 360° профили, назначайте кураторов и просматривайте доступы.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowGroupsModal(true)}
          >
            <Layers size={15} />
            {tr("Groups", "Группы")}
          </button>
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
            {tr("Add student", "Добавить студента")}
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
                : feedback.type === "warning"
                  ? "var(--wise-warning-bg)"
                  : "var(--wise-success-bg)",
            color:
              feedback.type === "error"
                ? "var(--wise-danger-text)"
                : feedback.type === "warning"
                  ? "var(--wise-warning-text)"
                  : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : feedback.type === "warning"
                  ? "1px solid var(--wise-warning-border)"
                  : "1px solid var(--wise-success-border)",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label={tr("Dismiss notification", "Скрыть уведомление")}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Students", "Всего студентов")}</span>
            <strong>{counts.total}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Students", "Активные студенты")}</span>
            <strong>{counts.active}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.neutral}`}>
            <Archive size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Archived Students", "В архиве")}</span>
            <strong>{counts.archived}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <ShieldAlert size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Without Curator", "Без куратора")}</span>
            <strong>{counts.unassigned}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              { key: "All", count: counts.total },
              { key: "Active", count: counts.active },
              { key: "Archived", count: counts.archived },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`${styles.filterPill} ${
                  statusFilter === tab.key ? styles.filterPillActive : ""
                }`}
                onClick={() => {
                  if (statusFilter !== tab.key || page !== 1) {
                    setLoading(true);
                  }
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
              >
                {translateStatus(tab.key)}
                <span className={styles.filterCount}>{tab.count}</span>
              </button>
            ))}
          </div>

          <div className={styles.controlsRight}>
            <WiseSelect
              ariaLabel={tr("Filter by group category", "Категория группы")}
              value={groupCategoryFilter}
              onChange={(val) => {
                setLoading(true);
                setGroupCategoryFilter(val);
                setGroupFilter("all");
                setPage(1);
              }}
              options={[
                { value: "all", label: tr("All categories", "Все категории") },
                ...groupCategories.map((cat) => ({ value: cat, label: cat })),
              ]}
              style={{ minWidth: 155 }}
            />

            <WiseSelect
              ariaLabel={tr("Filter by main group", "Основная группа")}
              value={mainGroupFilter}
              onChange={(val) => {
                setLoading(true);
                setMainGroupFilter(val);
                setGroupFilter("all");
                setPage(1);
              }}
              options={[
                { value: "all", label: tr("All main groups", "Все осн. группы") },
                ...mainGroups.map((g) => ({
                  value: g.id,
                  label: g.name,
                })),
              ]}
              style={{ minWidth: 155 }}
            />

            <WiseSelect
              ariaLabel={tr("Filter by subgroup", "Подгруппа")}
              value={groupFilter}
              onChange={(val) => {
                setLoading(true);
                setGroupFilter(val);
                setPage(1);
              }}
              options={[
                { value: "all", label: tr("All subgroups", "Все подгруппы") },
                ...subgroupsForSelect.map((g) => ({
                  value: g.id,
                  label: `${g.name}${g.parentGroup?.name ? ` (${g.parentGroup.name})` : ""}`,
                })),
              ]}
              style={{ minWidth: 165 }}
            />

            <WiseSelect
              ariaLabel={tr("Filter by color tag", "Фильтр по цвету")}
              value={subgroupColorFilter}
              onChange={(val) => {
                setLoading(true);
                setSubgroupColorFilter(val);
                setPage(1);
              }}
              options={[
                { value: "all", label: tr("All colors", "Все цвета") },
                ...GROUP_COLOR_OPTIONS.map((c) => ({
                  value: c.key,
                  label: isRu ? c.ru : c.en,
                })),
              ]}
              style={{ minWidth: 135 }}
            />

            <WiseSelect
              ariaLabel={tr("Filter by curator", "Фильтр по куратору")}
              value={curatorFilter}
              onChange={(val) => {
                setLoading(true);
                setCuratorFilter(val);
                setPage(1);
              }}
              options={[
                { value: "all", label: tr("All curators", "Все кураторы") },
                { value: "unassigned", label: tr("Without curator", "Без куратора") },
                ...curators.map((c) => ({ value: c.id, label: c.name })),
              ]}
              style={{ minWidth: 155 }}
            />

            <WiseSelect
              ariaLabel={tr("Filter by mentor", "Фильтр по ментору")}
              value={mentorFilter}
              onChange={(val) => {
                setLoading(true);
                setMentorFilter(val);
                setPage(1);
              }}
              options={[
                { value: "all", label: tr("All mentors", "Все менторы") },
                { value: "unassigned", label: tr("Without mentor", "Без ментора") },
                ...mentors.map((m) => ({ value: m.id, label: m.name })),
              ]}
              style={{ minWidth: 150 }}
            />

            <WiseSelect
              ariaLabel={tr("Sort students", "Сортировка")}
              value={`${sortBy}:${sortOrder}`}
              onChange={(val) => {
                const [field, order] = val.split(":");
                setLoading(true);
                setSortBy(field);
                setSortOrder(order);
                setPage(1);
              }}
              options={[
                { value: "createdAt:desc", label: tr("Newest first", "Сначала новые") },
                { value: "fullName:asc", label: tr("Name A–Z", "Имя А–Я") },
                { value: "fullName:desc", label: tr("Name Z–A", "Имя Я–А") },
                { value: "cachedProgressPercent:desc", label: tr("Highest progress", "По прогрессу") },
              ]}
              style={{ minWidth: 150 }}
            />

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search student, email, major...", "Поиск студента, email, специальности...")}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error ? (
          <div className={styles.emptyState}>
            <ShieldAlert size={30} />
            <h3>{tr("Could not load students", "Ошибка загрузки студентов")}</h3>
            <p>{error}</p>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={loadStudents}
            >
              {tr("Try again", "Повторить")}
            </button>
          </div>
        ) : loading && !hasLoadedOnce ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("Loading students...", "Загрузка студентов...")}</h3>
          </div>
        ) : students.length === 0 && !loading ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("No students match your filters", "Нет студентов по выбранным фильтрам")}</h3>
            <p>
              {counts.total === 0
                ? tr("Create your first student record to get started.", "Создайте первого студента, чтобы начать работу.")
                : tr("Try clearing the search query or switching status filters.", "Попробуйте очистить поиск или переключить фильтр статуса.")}
            </p>
            {counts.total > 0 ? (
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setLoading(true);
                  setStatusFilter("All");
                  setCuratorFilter("all");
                  setMentorFilter("all");
                  setGroupCategoryFilter("all");
                  setMainGroupFilter("all");
                  setGroupFilter("all");
                  setSubgroupColorFilter("all");
                  setSearchInput("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
              >
                {tr("Reset filters", "Сбросить фильтры")}
              </button>
            ) : (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={openAddModal}
              >
                <Plus size={15} />
                {tr("Add student", "Добавить студента")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className={`${styles.tableWrap} ${
                loading ? styles.tableLoadingOverlay : ""
              }`}
              aria-busy={loading}
            >
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Academic & Target", "Обучение и цель")}</th>
                    <th>{tr("Curator & Mentor", "Куратор и ментор")}</th>
                    <th>{tr("Progress", "Прогресс")}</th>
                    <th>{tr("Presence", "Присутствие")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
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
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <strong>{student.name}</strong>
                              <StudentColorTagBadge colorTag={student.colorTag} compact />
                            </div>
                            <span>{student.email}</span>
                            {student.subgroups?.length > 0 && (
                              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                                {student.subgroups.map((sg) => (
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
                        </Link>
                      </td>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{student.major || tr("Undecided", "Не указана")}</strong>
                          <span>
                            {student.targetCountries?.length > 0
                              ? student.targetCountries.join(", ")
                              : student.targetCountry || "—"}
                            {student.cycle ? ` · ${student.cycle}` : ""}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                          {student.primaryCurator ? (
                            <button
                              type="button"
                              disabled={student.isArchived}
                              onClick={() => openAssignModal(student)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                fontWeight: 600,
                                color: "var(--wise-navy)",
                                background: "transparent",
                                border: 0,
                                cursor: student.isArchived ? "default" : "pointer",
                                padding: 0,
                              }}
                            >
                              <UserCheck size={14} color="var(--wise-accent-text)" />
                              {student.primaryCurator.curatorName}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={student.isArchived}
                              className={styles.smallButton}
                              onClick={() => openAssignModal(student)}
                            >
                              {tr("Assign curator", "Назначить куратора")}
                            </button>
                          )}

                          {student.assignedMentor ? (
                            <button
                              type="button"
                              disabled={student.isArchived}
                              onClick={() => openAssignMentorModal(student)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                fontSize: 12,
                                fontWeight: 600,
                                color: "var(--wise-mentor-text)",
                                background: "transparent",
                                border: 0,
                                cursor: student.isArchived ? "default" : "pointer",
                                padding: 0,
                              }}
                            >
                              <UserCog size={13} color="var(--wise-mentor-text)" />
                              {student.assignedMentor.mentorName}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={student.isArchived}
                              onClick={() => openAssignMentorModal(student)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: 11.5,
                                fontWeight: 500,
                                color: "var(--wise-muted)",
                                background: "transparent",
                                border: 0,
                                cursor: student.isArchived ? "default" : "pointer",
                                padding: 0,
                              }}
                            >
                              <UserCog size={12} />
                              {tr("+ Assign mentor", "+ Назначить ментора")}
                            </button>
                          )}
                        </div>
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
                        <PresenceBadge
                          presence={student.presence}
                          lastSeenAt={student.lastSeenAt}
                          compact
                        />
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                          <StatusBadge value={student.status} />
                          <RoadmapStatusBadge
                            roadmapUrl={student.roadmapUrl}
                            showAction
                            compact
                          />
                        </div>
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
                            title={tr("View login password (Admin only)", "Посмотреть пароль (только админ)")}
                            aria-label={tr(`View password for ${student.name}`, `Посмотреть пароль ${student.name}`)}
                            onClick={() => handleViewCredentials(student)}
                          >
                            <KeyRound size={14} />
                          </button>
                          {!student.isArchived ? (
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              title={tr("Archive student", "Архивировать студента")}
                              aria-label={tr(`Archive ${student.name}`, `Архивировать ${student.name}`)}
                              onClick={() => setArchiveConfirm(student)}
                            >
                              <Archive size={15} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("Restore student", "Восстановить студента")}
                              aria-label={tr(`Restore ${student.name}`, `Восстановить ${student.name}`)}
                              onClick={() => handleRestoreStudent(student)}
                            >
                              <RotateCcw size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                            title={tr("Delete student permanently", "Удалить студента навсегда")}
                            aria-label={tr(`Delete ${student.name}`, `Удалить ${student.name}`)}
                            onClick={() => setDeleteConfirm(student)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <nav
              className={styles.paginationBar}
              aria-label={tr("Students pagination", "Пагинация студентов")}
            >
              <div className={styles.paginationSummary}>
                <span className={styles.paginationRange}>
                  {(() => {
                    const startItem =
                      meta.total === 0 ? 0 : (meta.page - 1) * meta.limit + 1;
                    const endItem =
                      meta.total === 0
                        ? 0
                        : Math.min(meta.total, (meta.page - 1) * meta.limit + students.length);
                    return tr(
                      `Showing ${startItem}–${endItem} of ${meta.total} students (Page ${meta.page} of ${meta.totalPages})`,
                      `Показано ${startItem}–${endItem} из ${meta.total} студентов (Стр. ${meta.page} из ${meta.totalPages})`,
                    );
                  })()}
                </span>

                <label className={styles.pageSizeWrap}>
                  <span>{tr("Per page:", "На странице:")}</span>
                  <WiseSelect
                    compact
                    ariaLabel={tr("Students per page", "Студентов на странице")}
                    value={String(limit)}
                    disabled={loading}
                    onChange={(val) => {
                      const nextLimit = Number(val);
                      setLoading(true);
                      setLimit(nextLimit);
                      setPage(1);
                    }}
                    options={PAGE_SIZE_OPTIONS.map((opt) => ({
                      value: String(opt),
                      label: String(opt),
                    }))}
                    style={{ width: 76 }}
                  />
                </label>
              </div>

              <div className={styles.paginationControls}>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={loading || page <= 1 || !meta.hasPreviousPage}
                  onClick={() => goToPage(page - 1)}
                >
                  <ChevronLeft size={14} />
                  {tr("Previous", "Назад")}
                </button>

                <div className={styles.paginationPages}>
                  {getVisiblePageNumbers(meta.page, meta.totalPages).map(
                    (entry, idx) =>
                      entry === "ellipsis" ? (
                        <span key={`ellipsis-${idx}`} className={styles.pageEllipsis}>
                          …
                        </span>
                      ) : (
                        <button
                          key={entry}
                          type="button"
                          className={`${styles.pageNumberBtn} ${
                            entry === meta.page ? styles.pageNumberBtnActive : ""
                          }`}
                          aria-current={entry === meta.page ? "page" : undefined}
                          disabled={loading || entry === meta.page}
                          onClick={() => goToPage(entry)}
                        >
                          {entry}
                        </button>
                      ),
                  )}
                </div>

                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={loading || page >= meta.totalPages || !meta.hasNextPage}
                  onClick={() => goToPage(page + 1)}
                >
                  {tr("Next", "Далее")}
                  <ChevronRight size={14} />
                </button>
              </div>
            </nav>
          </>
        )}
      </section>

      {showAddModal && (
        <Modal
          title={tr("Add New Student", "Добавить студента")}
          subtitle={tr(
            "An 8-character password will be generated automatically and the student account will be activated immediately.",
            "8-символьный пароль сгенерируется автоматически, а аккаунт студента будет сразу активен.",
          )}
          onClose={() => setShowAddModal(false)}
        >
          <form onSubmit={handleAddSubmit}>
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
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, firstName: e.target.value }))
                  }
                  placeholder={tr("e.g. Timur", "напр. Тимур")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Last Name *", "Фамилия *")}</label>
                <input
                  required
                  value={form.lastName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, lastName: e.target.value }))
                  }
                  placeholder={tr("e.g. Bekov", "напр. Беков")}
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
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="student@wise.edu"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={form.phone}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="+996 700 000 000"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span>{tr("Parent / Guardian Phone", "Телефон родителя / опекуна")}</span>
                  <FieldVisibilityBadge
                    visibility="staff_only"
                    compact
                  />
                </label>
                <input
                  value={form.parentPhone}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, parentPhone: e.target.value }))
                  }
                  placeholder="+996 700 111 222"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Citizenship / Nationality", "Гражданство")}</label>
                <input
                  value={form.citizenshipInput}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, citizenshipInput: e.target.value }))
                  }
                  placeholder={tr("e.g. Kyrgyzstan, Kazakhstan", "напр. Кыргызстан, Казахстан")}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Student Color Tag", "Цветовая метка ученика")}</span>
                <FieldVisibilityBadge visibility="staff_only" compact />
              </label>
              <StudentColorTagPicker
                value={form.colorTag || ""}
                onChange={(colorKey) =>
                  setForm((prev) => ({ ...prev, colorTag: colorKey || "" }))
                }
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Residence Country", "Страна проживания")}</label>
                <input
                  value={form.country}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, country: e.target.value }))
                  }
                  placeholder="Kyrgyzstan"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("City", "Город")}</label>
                <input
                  value={form.city}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, city: e.target.value }))
                  }
                  placeholder={tr("e.g. Bishkek", "напр. Бишкек")}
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
                <label>{tr("Target Countries", "Целевые страны")}</label>
                <TargetCountryPicker
                  values={form.targetCountries}
                  extraCountries={targetCountries}
                  onChange={(vals) =>
                    setForm((prev) => ({
                      ...prev,
                      targetCountries: vals,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Program Start Date", "Дата начала обучения")}</label>
                <input
                  type="date"
                  value={form.programStartDate}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, programStartDate: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Expected End Date", "Ожидаемая дата окончания")}</label>
                <input
                  type="date"
                  value={form.programEndDate}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, programEndDate: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Admissions Cycle", "Цикл поступления")}</label>
                <WiseSelect
                  value={form.admissionCycleId}
                  onChange={(val) =>
                    setForm((prev) => ({ ...prev, admissionCycleId: val }))
                  }
                  options={[
                    { value: "", label: tr("None", "Не выбран") },
                    ...cycles.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Group", "Группа")}</label>
                <WiseSelect
                  value={form.groupId}
                  onChange={(val) =>
                    setForm((prev) => ({ ...prev, groupId: val }))
                  }
                  options={[
                    { value: "", label: tr("None", "Не выбрана") },
                    ...groups.map((g) => ({ value: g.id, label: g.name })),
                  ]}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Assign Curator", "Назначить куратора")}</label>
              <WiseSelect
                value={form.primaryCuratorId}
                onChange={(val) =>
                  setForm((prev) => ({
                    ...prev,
                    primaryCuratorId: val,
                  }))
                }
                options={[
                  { value: "", label: tr("Leave unassigned", "Оставить без куратора") },
                  ...activeCurators.map((c) => ({
                    value: c.id,
                    label: `${c.name} (${c.workload.activePrimaryCount}/${c.capacity})`,
                  })),
                ]}
              />
            </div>

            <div className={styles.formField}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span>{tr("Roadmap URL (optional)", "Ссылка на Roadmap (опционально)")}</span>
                <FieldVisibilityBadge visibility="student_visible" compact />
              </label>
              <input
                type="text"
                inputMode="url"
                value={form.roadmapUrl}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, roadmapUrl: e.target.value }))
                }
                placeholder="https://docs.google.com/... or https://notion.so/..."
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
                marginTop: 6,
                marginBottom: 8,
              }}
            >
              <KeyRound size={15} style={{ flexShrink: 0 }} />
              <span>
                {tr(
                  "Login email & an 8-char password will appear right after creation so you can copy or screenshot them.",
                  "Логин и 8-символьный пароль появятся сразу после создания, чтобы вы могли скопировать их или сделать скриншот.",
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
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={submitting}
              >
                <Plus size={16} />
                {submitting
                  ? tr("Creating...", "Создание...")
                  : tr("Create student", "Создать студента")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {assignModalStudent && (
        <Modal
          title={tr("Assign Curator", "Назначить куратора")}
          subtitle={tr(
            `Assign, replace, or remove ${assignModalStudent.name}'s Curator independently of their Mentor.`,
            `Назначьте, смените или открепите куратора для ${assignModalStudent.name} независимо от ментора.`,
          )}
          onClose={() => setAssignModalStudent(null)}
          maxWidth={480}
        >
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

          <form onSubmit={handlePrimaryAssignSubmit}>
            <div className={styles.formField}>
              <label>{tr("Curator", "Куратор")}</label>
              <WiseSelect
                value={selectedPrimaryId}
                onChange={setSelectedPrimaryId}
                placeholder={tr("Select curator...", "Выберите куратора...")}
                options={[
                  ...(assignModalStudent.curatorId
                    ? [{ value: "", label: tr("Remove Curator (unassign)", "Открепить куратора") }]
                    : [{ value: "", label: tr("Select active curator...", "Выберите активного куратора...") }]),
                  ...activeCurators.map((c) => ({
                    value: c.id,
                    label: `${c.name} (${c.workload.activePrimaryCount}/${c.capacity})`,
                  })),
                ]}
              />
            </div>

            <div className={styles.formField}>
              <label>{tr("Assignment Reason (optional)", "Причина назначения (необязательно)")}</label>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder={tr("e.g. Aligned with US STEM focus", "напр. Профиль US STEM")}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setAssignModalStudent(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={assignBusy || (!selectedPrimaryId && !assignModalStudent.curatorId)}
              >
                {assignBusy
                  ? tr("Saving...", "Сохранение...")
                  : !selectedPrimaryId && assignModalStudent.curatorId
                    ? tr("Remove Curator", "Открепить куратора")
                    : tr("Save Curator", "Сохранить куратора")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {assignMentorStudent && (
        <Modal
          title={tr(`Assign Mentor — ${assignMentorStudent.name}`, `Назначить ментора — ${assignMentorStudent.name}`)}
          subtitle={tr(
            "Assign, change, or remove this student's Mentor independently of their Curator.",
            "Назначьте, смените или открепите ментора студента независимо от куратора.",
          )}
          onClose={() => setAssignMentorStudent(null)}
        >
          <form onSubmit={handleSaveMentorAssignment}>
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
            <div className={styles.formField}>
              <label>{tr("Mentor", "Ментор")}</label>
              <WiseSelect
                value={selectedMentorId}
                onChange={setSelectedMentorId}
                options={[
                  ...(assignMentorStudent.mentorId
                    ? [{ value: "", label: tr("Remove Mentor (unassign)", "Открепить ментора") }]
                    : [{ value: "", label: tr("Select active mentor...", "Выберите активного ментора...") }]),
                  ...mentors
                    .filter((m) => m.rawStatus === "ACTIVE" && !m.isArchived)
                    .map((m) => ({
                      value: m.id,
                      label: `${m.name} (${m.workload?.activeStudentCount ?? 0}/${m.capacity})`,
                    })),
                ]}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Reason (optional)", "Причина (опционально)")}</label>
              <input
                value={mentorAssignReason}
                onChange={(e) => setMentorAssignReason(e.target.value)}
                placeholder={tr("e.g. STEM mentorship support", "напр. Менторская поддержка по STEM")}
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setAssignMentorStudent(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={
                  mentorAssignBusy ||
                  (!selectedMentorId && !assignMentorStudent.mentorId)
                }
              >
                {mentorAssignBusy
                  ? tr("Saving...", "Сохранение...")
                  : !selectedMentorId && assignMentorStudent.mentorId
                    ? tr("Remove Mentor", "Открепить ментора")
                    : tr("Save Mentor", "Сохранить ментора")}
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
            `Permanently deleting ${deleteConfirm.name} (${deleteConfirm.email}) will remove their account, assignments, goals, applications, and documents from the database. This cannot be undone.`,
            `Удаление ${deleteConfirm.name} (${deleteConfirm.email}) навсегда сотрёт аккаунт, задания, цели, заявки и документы студента из базы данных. Это действие нельзя отменить.`,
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
        students={students.filter((s) => !s.isArchived)}
        onChanged={refreshAll}
      />
    </div>
  );
}
