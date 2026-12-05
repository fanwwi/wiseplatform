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
  Mail,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import { studentsApi } from "../../../lib/services/studentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { invitationsApi } from "../../../lib/services/invitationsApi";
import { mapUiStatusToStudentEnum } from "../../../lib/apiMappers";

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
  fullName: "",
  email: "",
  phone: "",
  country: "Kyrgyzstan",
  city: "",
  targetCountry: "United States",
  major: "",
  grade: "Grade 11",
  graduationYear: "2027",
  admissionCycleId: "",
  groupId: "",
  primaryCuratorId: "",
  sendInvitation: false,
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
  const { tr, translateStatus } = useLanguage();

  // Query state
  const [statusFilter, setStatusFilter] = useState(
    statusParam === "Active" || statusParam === "Archived"
      ? statusParam
      : "All",
  );
  const [curatorFilter, setCuratorFilter] = useState(
    curatorParam === "unassigned" ? "unassigned" : "all",
  );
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
  const [cycles, setCycles] = useState([]);
  const [groups, setGroups] = useState([]);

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
  const [sendInviteOnAssign, setSendInviteOnAssign] = useState(false);
  const [selectedSecondaryId, setSelectedSecondaryId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  const [archiveConfirm, setArchiveConfirm] = useState(null);
  const [invitingId, setInvitingId] = useState(null);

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
      const [curatorsResult, settingsResult, allRes, activeRes, archivedRes, unassignedRes] =
        await Promise.allSettled([
          curatorsApi.list({ limit: 100, includeArchived: false }),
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
      if (settingsResult.status === "fulfilled") {
        setCycles(settingsResult.value?.cycles || []);
        setGroups(settingsResult.value?.groups || []);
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
  }, [page, limit, statusFilter, debouncedSearch, curatorFilter, sortBy, sortOrder, reloadTick, tr]);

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

  function formatInvitationFeedback(invitation, studentEmail) {
    if (!invitation) return null;
    if (invitation.mailDelivery?.isRealEmailDelivered) {
      return {
        type: "success",
        text: tr(
          `Activation invitation created and emailed to ${studentEmail}.`,
          `Приглашение создано и отправлено по email на ${studentEmail}.`,
        ),
      };
    }
    return {
      type: "warning",
      text: tr(
        `Activation invitation created for ${studentEmail}, but external SMTP email delivery is not configured (provider: ${invitation.mailDelivery?.provider || "console"}).`,
        `Приглашение для ${studentEmail} создано в системе, но внешняя SMTP-отправка email не настроена (провайдер: ${invitation.mailDelivery?.provider || "console"}).`,
      ),
    };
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
    if (!form.fullName.trim() || !form.email.trim()) return;
    setSubmitting(true);
    setModalError("");
    try {
      const result = await studentsApi.create({
        ...form,
        sendInvitation: Boolean(form.sendInvitation && form.primaryCuratorId),
      });
      setShowAddModal(false);
      setForm(emptyStudentForm);

      if (result.invitation) {
        setFeedback(formatInvitationFeedback(result.invitation, result.student.email));
      } else {
        setFeedback({
          type: "success",
          text: tr(
            `Student ${result.student.name} created successfully.`,
            `Студент ${result.student.name} успешно создан.`,
          ),
        });
      }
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
    setSendInviteOnAssign(false);
    setSelectedSecondaryId("");
  }

  async function handlePrimaryAssignSubmit(e) {
    e.preventDefault();
    if (!assignModalStudent || !selectedPrimaryId) {
      setModalError(
        tr("Please choose a Primary Curator.", "Выберите основного куратора."),
      );
      return;
    }
    setAssignBusy(true);
    setModalError("");
    try {
      const res = await studentsApi.assignPrimaryCurator(assignModalStudent.id, {
        curatorId: selectedPrimaryId,
        reason: assignReason,
        sendInvitationIfPending: sendInviteOnAssign,
      });

      if (res.invitation) {
        setFeedback(
          formatInvitationFeedback(res.invitation, assignModalStudent.email),
        );
      } else {
        setFeedback({
          type: "success",
          text: tr(
            `Primary curator updated for ${assignModalStudent.name}.`,
            `Основной куратор обновлён для ${assignModalStudent.name}.`,
          ),
        });
      }
      setAssignModalStudent(null);
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to assign Primary Curator.", "Не удалось назначить основного куратора."),
      );
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleAddSecondaryCurator() {
    if (!assignModalStudent || !selectedSecondaryId) return;
    setAssignBusy(true);
    setModalError("");
    try {
      const created = await studentsApi.assignSecondaryCurator(
        assignModalStudent.id,
        selectedSecondaryId,
      );
      setAssignModalStudent((prev) =>
        prev
          ? {
              ...prev,
              secondaryCurators: [...(prev.secondaryCurators || []), created],
            }
          : null,
      );
      setSelectedSecondaryId("");
      setFeedback({
        type: "success",
        text: tr(
          "Secondary (read-only) curator assigned.",
          "Второй куратор (только чтение) назначен.",
        ),
      });
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to assign secondary curator.", "Не удалось назначить второго куратора."),
      );
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleRemoveSecondaryCurator(curatorId) {
    if (!assignModalStudent) return;
    setAssignBusy(true);
    setModalError("");
    try {
      await studentsApi.removeSecondaryCurator(assignModalStudent.id, curatorId);
      setAssignModalStudent((prev) =>
        prev
          ? {
              ...prev,
              secondaryCurators: (prev.secondaryCurators || []).filter(
                (c) => c.curatorId !== curatorId,
              ),
            }
          : null,
      );
      setFeedback({
        type: "success",
        text: tr(
          "Secondary curator removed (history preserved).",
          "Второй куратор снят (история сохранена).",
        ),
      });
      refreshAll();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to remove secondary curator.", "Не удалось снять второго куратора."),
      );
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleCreateInvitation(student) {
    setInvitingId(student.id);
    try {
      const invitation = await invitationsApi.createForStudent(student.id);
      setFeedback(formatInvitationFeedback(invitation, student.email));
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not create invitation.", "Не удалось создать приглашение."),
      });
    } finally {
      setInvitingId(null);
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

  const activeCurators = curators.filter(
    (c) => c.rawStatus === "ACTIVE" && !c.isArchived,
  );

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
              "Manage enrolled applicants, open 360° student profiles, assign primary & secondary curators, and issue activation invitations.",
              "Управляйте поступающими, открывайте полные 360° профили, назначайте основных и дополнительных кураторов и создавайте приглашения.",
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
                ? "#fef2f2"
                : feedback.type === "warning"
                  ? "#fffbeb"
                  : "#ecfdf5",
            color:
              feedback.type === "error"
                ? "#991b1b"
                : feedback.type === "warning"
                  ? "#92400e"
                  : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : feedback.type === "warning"
                  ? "1px solid #fde68a"
                  : "1px solid #a7f3d0",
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
            <select
              aria-label={tr("Filter by curator", "Фильтр по куратору")}
              className={styles.selectInput}
              value={curatorFilter}
              onChange={(e) => {
                setLoading(true);
                setCuratorFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">{tr("All curators", "Все кураторы")}</option>
              <option value="unassigned">{tr("Without curator", "Без куратора")}</option>
              {curators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label={tr("Sort students", "Сортировка")}
              className={styles.selectInput}
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [field, order] = e.target.value.split(":");
                setLoading(true);
                setSortBy(field);
                setSortOrder(order);
                setPage(1);
              }}
            >
              <option value="createdAt:desc">{tr("Newest first", "Сначала новые")}</option>
              <option value="fullName:asc">{tr("Name A–Z", "Имя А–Я")}</option>
              <option value="fullName:desc">{tr("Name Z–A", "Имя Я–А")}</option>
              <option value="cachedProgressPercent:desc">{tr("Highest progress", "По прогрессу")}</option>
            </select>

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
                    <th>{tr("Curators", "Кураторы")}</th>
                    <th>{tr("Progress", "Прогресс")}</th>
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
                            <strong>{student.name}</strong>
                            <span>
                              {student.email}
                              {!student.accountActivated && !student.isArchived && (
                                <em style={{ marginLeft: 6, color: "#b45309", fontStyle: "normal", fontWeight: 600 }}>
                                  · {tr("Pending activation", "Ожидает активации")}
                                </em>
                              )}
                            </span>
                          </div>
                        </Link>
                      </td>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{student.major || tr("Undecided", "Не указана")}</strong>
                          <span>
                            {student.targetCountry || "—"}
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
                                color: "#172b4d",
                                background: "transparent",
                                border: 0,
                                cursor: student.isArchived ? "default" : "pointer",
                                padding: 0,
                              }}
                            >
                              <UserCheck size={14} color="#1769ea" />
                              {student.primaryCurator.curatorName}
                              <span className={`${styles.badge} ${styles.badgeBlue}`} style={{ fontSize: 10 }}>
                                PRIMARY
                              </span>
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
                          {student.secondaryCurators?.length > 0 && (
                            <span style={{ fontSize: 11.5, color: "#64748b" }}>
                              +{student.secondaryCurators.length}{" "}
                              {tr("Secondary", "Доп.")}:{" "}
                              {student.secondaryCurators
                                .map((sc) => sc.curatorName)
                                .join(", ")}
                            </span>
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
                          {!student.isArchived && !student.accountActivated && (
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              disabled={!student.primaryCurator || invitingId === student.id}
                              title={
                                student.primaryCurator
                                  ? tr("Create activation invitation", "Создать приглашение для активации")
                                  : tr("Assign a Primary Curator first to create invitation", "Сначала назначьте основного куратора")
                              }
                              aria-label={tr(`Invite ${student.name}`, `Пригласить ${student.name}`)}
                              onClick={() => handleCreateInvitation(student)}
                            >
                              <Mail size={14} />
                            </button>
                          )}
                          {!student.isArchived && (
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              title={tr("Archive student", "Архивировать студента")}
                              aria-label={tr(`Archive ${student.name}`, `Архивировать ${student.name}`)}
                              onClick={() => setArchiveConfirm(student)}
                            >
                              <Archive size={15} />
                            </button>
                          )}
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
                  <select
                    aria-label={tr("Students per page", "Студентов на странице")}
                    className={styles.pageSizeSelect}
                    value={limit}
                    disabled={loading}
                    onChange={(e) => {
                      const nextLimit = Number(e.target.value);
                      setLoading(true);
                      setLimit(nextLimit);
                      setPage(1);
                    }}
                  >
                    {PAGE_SIZE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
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
            "Create a student profile in PostgreSQL and optionally issue an activation invitation.",
            "Создайте профиль студента в базе и при необходимости выпустите приглашение для активации.",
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
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, fullName: e.target.value }))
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
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={form.phone}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="+996 700 000 000"
                />
              </div>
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
                  value={form.admissionCycleId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, admissionCycleId: e.target.value }))
                  }
                >
                  <option value="">{tr("None", "Не выбран")}</option>
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Group", "Группа")}</label>
                <select
                  value={form.groupId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, groupId: e.target.value }))
                  }
                >
                  <option value="">{tr("None", "Не выбрана")}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Assign Primary Curator", "Назначить основного куратора")}</label>
              <select
                value={form.primaryCuratorId}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    primaryCuratorId: e.target.value,
                    sendInvitation: e.target.value ? prev.sendInvitation : false,
                  }))
                }
              >
                <option value="">{tr("Leave unassigned", "Оставить без куратора")}</option>
                {activeCurators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.workload.activePrimaryCount}/{c.capacity})
                  </option>
                ))}
              </select>
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                color: form.primaryCuratorId ? "#334155" : "#94a3b8",
                marginTop: 6,
                marginBottom: 8,
                cursor: form.primaryCuratorId ? "pointer" : "not-allowed",
              }}
            >
              <input
                type="checkbox"
                disabled={!form.primaryCuratorId}
                checked={form.sendInvitation}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    sendInvitation: e.target.checked,
                  }))
                }
              />
              {tr(
                "Create activation invitation upon student creation (requires Primary Curator)",
                "Создать приглашение для активации сразу после создания (требуется основной куратор)",
              )}
            </label>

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
          title={tr("Manage Curator Assignments", "Управление кураторами")}
          subtitle={tr(
            `Assign Primary or Secondary (read-only) curators for ${assignModalStudent.name}`,
            `Назначьте основного или дополнительного куратора (только чтение) для ${assignModalStudent.name}`,
          )}
          onClose={() => setAssignModalStudent(null)}
          maxWidth={500}
        >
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

          <form onSubmit={handlePrimaryAssignSubmit}>
            <div className={styles.formField}>
              <label>{tr("Primary Curator (Full Access)", "Основной куратор (полный доступ)")}</label>
              <select
                value={selectedPrimaryId}
                onChange={(e) => setSelectedPrimaryId(e.target.value)}
                required
              >
                <option value="">{tr("Select curator...", "Выберите куратора...")}</option>
                {activeCurators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.workload.activePrimaryCount}/{c.capacity})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.formField}>
              <label>{tr("Reassignment Reason (optional)", "Причина назначения (необязательно)")}</label>
              <input
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder={tr("e.g. Aligned with US STEM focus", "напр. Профиль US STEM")}
              />
            </div>

            {!assignModalStudent.accountActivated && (
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  color: "#334155",
                  marginBottom: 10,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={sendInviteOnAssign}
                  onChange={(e) => setSendInviteOnAssign(e.target.checked)}
                />
                {tr(
                  "Also create activation invitation if student account is still pending",
                  "Также создать приглашение для активации, если аккаунт не активирован",
                )}
              </label>
            )}

            <div className={styles.modalActions}>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={assignBusy || !selectedPrimaryId}
              >
                {assignBusy
                  ? tr("Saving...", "Сохранение...")
                  : tr("Save Primary Curator", "Сохранить основного куратора")}
              </button>
            </div>
          </form>

          <hr style={{ margin: "18px 0", border: 0, borderTop: "1px solid #e8edf5" }} />

          <div>
            <strong style={{ display: "block", fontSize: 13, marginBottom: 8 }}>
              {tr("Secondary Curators (Read-Only Advisory)", "Дополнительные кураторы (только чтение)")}
            </strong>

            {(assignModalStudent.secondaryCurators || []).length === 0 ? (
              <p style={{ fontSize: 12.5, color: "#7d8ba0", margin: "0 0 10px" }}>
                {tr("No secondary curators assigned.", "Дополнительные кураторы не назначены.")}
              </p>
            ) : (
              <div className={styles.listStack} style={{ marginBottom: 12 }}>
                {assignModalStudent.secondaryCurators.map((sc) => (
                  <div className={styles.listRow} key={sc.curatorId}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      {sc.curatorName}
                    </span>
                    <button
                      type="button"
                      className={styles.smallButton}
                      disabled={assignBusy}
                      onClick={() => handleRemoveSecondaryCurator(sc.curatorId)}
                    >
                      {tr("Remove", "Снять")}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <select
                className={styles.selectInput}
                style={{ flex: 1 }}
                value={selectedSecondaryId}
                onChange={(e) => setSelectedSecondaryId(e.target.value)}
              >
                <option value="">{tr("Add secondary curator...", "Добавить второго куратора...")}</option>
                {activeCurators
                  .filter(
                    (c) =>
                      c.id !== assignModalStudent.curatorId &&
                      !(assignModalStudent.secondaryCurators || []).some(
                        (sc) => sc.curatorId === c.id,
                      ),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={assignBusy || !selectedSecondaryId}
                onClick={handleAddSecondaryCurator}
              >
                {tr("Add", "Добавить")}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {archiveConfirm && (
        <ConfirmDialog
          title={tr("Archive Student?", "Архивировать студента?")}
          message={tr(
            `Archiving ${archiveConfirm.name} will revoke active sessions and pending invitations while preserving all historical records.`,
            `Архивация ${archiveConfirm.name} отзовёт активные сессии и приглашения, сохранив все исторические данные.`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
          danger
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={handleConfirmArchive}
        />
      )}
    </div>
  );
}
