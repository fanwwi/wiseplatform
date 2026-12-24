"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  History,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  User,
  X,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import AssignmentDistributionWizard from "./AssignmentDistributionWizard";
import AssignmentReviewModal from "./AssignmentReviewModal";
import AssignmentHistoryModal from "./AssignmentHistoryModal";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  ASSIGNMENT_STATUS_OPTIONS,
  PRIORITY_OPTIONS,
} from "../../lib/apiMappers";
import {
  dateTimeLocalToIso,
  formatDateTimeCompact,
  formatDeadlineDateTime,
  getDeadlineUrgency,
  getEffectiveTimezone,
  isoToDateTimeLocal,
} from "../../lib/deadlineUtils";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import styles from "./StaffMyAssignmentsSection.module.css";

const PAGE_SIZE = 6;

/**
 * Dedicated "My Assignments" section embedded on BOTH Curator and Mentor dashboards.
 * Integrates directly with the existing WISE Assignments API (`scope=MINE`),
 * preserving independent Curator vs Mentor ownership, deadline date+time + timezone handling,
 * overdue & upcoming indicators (without auto-rejection), and in-place create/edit/review actions.
 */
export default function StaffMyAssignmentsSection({
  role = "CURATOR", // "CURATOR" | "MENTOR"
  assignedRows = [],
  reloadTick = 0,
  onMutated,
}) {
  const { user } = useAuth();
  const { locale, tr, translateStatus } = useLanguage();
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  const isCurator = role === "CURATOR";
  const basePath = isCurator ? "/curator" : "/mentor";

  const eligibleStudents = useMemo(() => {
    if (isCurator) {
      return assignedRows
        .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
        .map((r) => r.student);
    }
    return assignedRows.map((r) => r.student).filter(Boolean);
  }, [assignedRows, isCurator]);

  const [assignments, setAssignments] = useState([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [summary, setSummary] = useState({
    total: 0,
    pendingReview: 0,
    approved: 0,
    overdue: 0,
    revisionRequired: 0,
  });
  const [categories, setCategories] = useState([]);
  const [templates, setTemplates] = useState([]);

  const [quickFilter, setQuickFilter] = useState("ALL"); // ALL | OVERDUE | UPCOMING | PENDING_REVIEW | COMPLETED
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [localTick, setLocalTick] = useState(0);

  // Modals
  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    title: "",
    description: "",
    personalInstruction: "",
    priority: "MEDIUM",
    status: "ASSIGNED",
    currentDeadlineLocal: "",
    rescheduleReason: "",
    allowResubmission: true,
  });
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [historyModal, setHistoryModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const refresh = useCallback(() => {
    setLocalTick((n) => n + 1);
  }, []);

  // Load categories & templates for quick Create Assignment wizard
  useEffect(() => {
    let active = true;
    Promise.all([
      assignmentsApi.listCategories().catch(() => []),
      assignmentsApi
        .listTemplates({ page: 1, limit: 30 })
        .then((res) => res?.data || [])
        .catch(() => []),
    ]).then(([cats, tpls]) => {
      if (!active) return;
      setCategories(cats || []);
      setTemplates(tpls || []);
    });
    return () => {
      active = false;
    };
  }, [reloadTick, localTick]);

  // Load staff member's own assignments (scope=MINE) from backend
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      try {
        const now = new Date();
        const in72h = new Date(now.getTime() + 72 * 3_600_000);

        let effectiveStatus =
          statusFilter !== "ALL" && statusFilter !== "OVERDUE"
            ? statusFilter
            : undefined;
        let overdueOnly = statusFilter === "OVERDUE" ? true : undefined;
        let deadlineFrom;
        let deadlineTo;

        if (quickFilter === "OVERDUE") {
          overdueOnly = true;
          effectiveStatus = undefined;
        } else if (quickFilter === "UPCOMING") {
          deadlineFrom = now.toISOString();
          deadlineTo = in72h.toISOString();
        } else if (quickFilter === "PENDING_REVIEW") {
          effectiveStatus = effectiveStatus || "SUBMITTED";
        } else if (quickFilter === "COMPLETED") {
          effectiveStatus = "APPROVED";
        }

        const res = await assignmentsApi.list(
          {
            page,
            limit: PAGE_SIZE,
            scope: "MINE",
            status: effectiveStatus,
            overdueOnly,
            deadlineFrom,
            deadlineTo,
            search: debouncedSearch || undefined,
            sortBy: "currentDeadlineAt",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setAssignments(res.data || []);
        setMeta(
          res.meta || {
            page: 1,
            limit: PAGE_SIZE,
            total: 0,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        );
        if (res.summary) setSummary(res.summary);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load your assignments.", "Не удалось загрузить ваши задания."),
        );
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    page,
    quickFilter,
    statusFilter,
    debouncedSearch,
    reloadTick,
    localTick,
    tr,
  ]);

  const canManageItem = useCallback(
    (item) => {
      if (!item) return false;
      if (typeof item.canManage === "boolean") return item.canManage;
      const ownerRole = String(
        item.creatorRole || item.ownerRole || "",
      ).toUpperCase();
      if (isCurator) {
        return item.assignmentRole === "PRIMARY" && ownerRole === "CURATOR";
      }
      return ownerRole === "MENTOR";
    },
    [isCurator],
  );

  function openEditModal(item) {
    if (!canManageItem(item)) return;
    setModalError("");
    setEditForm({
      title: item.title || "",
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      priority: item.rawPriority || "MEDIUM",
      status: item.rawStatus || "ASSIGNED",
      currentDeadlineLocal: isoToDateTimeLocal(
        item.currentDeadlineAt || item.deadline,
        viewerTimezone,
      ),
      rescheduleReason: "",
      allowResubmission: item.allowResubmission !== false,
    });
    setEditTarget(item);
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    if (!editTarget || !editForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      const deadlineIso = editForm.currentDeadlineLocal
        ? dateTimeLocalToIso(editForm.currentDeadlineLocal, viewerTimezone)
        : undefined;
      const updated = await assignmentsApi.update(editTarget.id, {
        title: editForm.title,
        description: editForm.description,
        personalInstruction: editForm.personalInstruction,
        priority: editForm.priority,
        status: editForm.status,
        currentDeadlineAt: deadlineIso,
        rescheduleReason: editForm.rescheduleReason,
        allowResubmission: editForm.allowResubmission,
      });
      if (updated?.id) {
        setAssignments((prev) =>
          prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)),
        );
      }
      setEditTarget(null);
      setFeedback({
        type: "success",
        text: tr("Assignment updated.", "Задание обновлено."),
      });
      refresh();
      onMutated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not update assignment.", "Не удалось обновить задание."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function openReviewModal(item) {
    setModalError("");
    setReviewFeedback("");
    setCommentBody("");
    setReviewTarget(item);
    try {
      const detail = await assignmentsApi.getById(item.id);
      setReviewTarget(detail);
    } catch {
      // keep snapshot
    }
  }

  async function handleReviewDecision(decision, extra = {}) {
    if (
      !reviewTarget ||
      !canManageItem(reviewTarget) ||
      reviewTarget.rawStatus === "APPROVED"
    ) {
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createReview(reviewTarget.id, {
        decision,
        feedback: reviewFeedback,
        rejectionReason: extra.rejectionReason,
        overrideReason: extra.overrideReason,
        submissionId: reviewTarget.latestSubmission?.id,
      });
      setReviewTarget(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          decision === "APPROVED"
            ? tr("Submission accepted.", "Работа принята.")
            : decision === "NOT_ACCEPTED"
              ? tr("Assignment marked Not Accepted.", "Отмечено как «Не принято».")
              : decision === "REVISION_REQUIRED"
                ? tr("Revision requested.", "Запрошена доработка.")
                : tr("Marked under review.", "Статус: на проверке."),
      });
      refresh();
      onMutated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to save review.", "Не удалось сохранить проверку."),
      );
      refresh();
      assignmentsApi
        .getById(reviewTarget.id)
        .then(setReviewTarget)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function handlePostComment(e) {
    e.preventDefault();
    if (!reviewTarget || !canManageItem(reviewTarget) || !commentBody.trim()) {
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.addComment(reviewTarget.id, {
        body: commentBody,
        reviewId: reviewTarget.latestReview?.id,
      });
      setCommentBody("");
      const detail = await assignmentsApi.getById(reviewTarget.id);
      setReviewTarget(detail);
      refresh();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to post comment.", "Не удалось добавить комментарий."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(item) {
    setHistoryModal({ item, data: null, loading: true });
    try {
      const data = await assignmentsApi.getHistory(item.id);
      setHistoryModal({ item, data, loading: false });
    } catch {
      setHistoryModal({ item, data: null, loading: false });
    }
  }

  const upcomingCountOnPage = useMemo(
    () =>
      assignments.filter((item) => getDeadlineUrgency(item).isUpcoming).length,
    [assignments],
  );

  const priorityBadgeClass = (rawPriority) => {
    const p = String(rawPriority || "MEDIUM").toUpperCase();
    if (p === "HIGH") return styles.priorityHigh;
    if (p === "LOW") return styles.priorityLow;
    return styles.priorityMedium;
  };

  return (
    <section className={styles.section} aria-label={tr("My Assignments", "Мои задания")}>
      <div className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <div className={styles.titleRow}>
            <ClipboardList size={19} color="var(--wise-accent)" />
            <h2 className={styles.title}>{tr("My Assignments", "Мои задания")}</h2>
          </div>
          <p className={styles.subtitle}>
            {tr(
              "Assignments you created or own for review. Edit descriptions, manage deadlines with exact times, and review student submissions.",
              "Задания, созданные вами или закреплённые за вами для проверки. Редактируйте описания, управляйте дедлайнами со временем и проверяйте работы.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={adminStyles.smallButton}
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw size={13} />
            {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={adminStyles.primaryButton}
            disabled={eligibleStudents.length === 0}
            title={
              eligibleStudents.length === 0
                ? isCurator
                  ? tr(
                      "You need at least one active Primary student to create assignments.",
                      "Нужен хотя бы один основной студент для создания заданий.",
                    )
                  : tr(
                      "You need at least one assigned student to create assignments.",
                      "Нужен хотя бы один назначенный студент для создания заданий.",
                    )
                : undefined
            }
            onClick={() => setShowCreateWizard(true)}
          >
            <Plus size={14} />
            {tr("Create Assignment", "Создать задание")}
          </button>
          <Link
            href={`${basePath}/assignments`}
            className={adminStyles.secondaryButton}
          >
            {tr("All Assignments", "Все задания")}
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background:
              feedback.type === "error"
                ? "var(--wise-danger-bg)"
                : "var(--wise-success-bg)",
            color:
              feedback.type === "error"
                ? "var(--wise-danger-text)"
                : "var(--wise-success-text)",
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
            <X size={14} />
          </button>
        </div>
      )}

      {/* Interactive summary metrics */}
      <div className={styles.metricsStrip}>
        <button
          type="button"
          className={`${styles.metricPill} ${
            quickFilter === "ALL" ? styles.metricPillActive : ""
          }`}
          onClick={() => {
            setQuickFilter("ALL");
            setStatusFilter("ALL");
            setPage(1);
          }}
        >
          <span className={styles.metricLabel}>
            {tr("My Total", "Всего моих")}
          </span>
          <strong className={styles.metricValue}>{summary.total ?? 0}</strong>
        </button>

        <button
          type="button"
          className={`${styles.metricPill} ${styles.metricWarning} ${
            quickFilter === "PENDING_REVIEW" ? styles.metricPillActive : ""
          }`}
          onClick={() => {
            setQuickFilter("PENDING_REVIEW");
            setStatusFilter("ALL");
            setPage(1);
          }}
        >
          <span className={styles.metricLabel}>
            {tr("Pending Review", "На проверке")}
          </span>
          <strong className={styles.metricValue}>
            {summary.pendingReview ?? 0}
          </strong>
        </button>

        <button
          type="button"
          className={`${styles.metricPill} ${styles.metricDanger} ${
            quickFilter === "OVERDUE" ? styles.metricPillActive : ""
          }`}
          onClick={() => {
            setQuickFilter("OVERDUE");
            setStatusFilter("ALL");
            setPage(1);
          }}
        >
          <span className={styles.metricLabel}>
            {tr("Overdue", "Просрочено")}
          </span>
          <strong className={styles.metricValue}>{summary.overdue ?? 0}</strong>
        </button>

        <button
          type="button"
          className={`${styles.metricPill} ${
            quickFilter === "UPCOMING" ? styles.metricPillActive : ""
          }`}
          onClick={() => {
            setQuickFilter("UPCOMING");
            setStatusFilter("ALL");
            setPage(1);
          }}
        >
          <span className={styles.metricLabel}>
            {tr("Upcoming (72h)", "Ближайшие (72ч)")}
          </span>
          <strong className={styles.metricValue}>
            {quickFilter === "UPCOMING" ? meta.total : upcomingCountOnPage}
          </strong>
        </button>

        <button
          type="button"
          className={`${styles.metricPill} ${styles.metricSuccess} ${
            quickFilter === "COMPLETED" ? styles.metricPillActive : ""
          }`}
          onClick={() => {
            setQuickFilter("COMPLETED");
            setStatusFilter("ALL");
            setPage(1);
          }}
        >
          <span className={styles.metricLabel}>
            {tr("Approved", "Принято")}
          </span>
          <strong className={styles.metricValue}>{summary.approved ?? 0}</strong>
        </button>
      </div>

      {/* Filter & Search bar */}
      <div className={styles.filterRow}>
        <div className={styles.filterPills}>
          {[
            { id: "ALL", label: tr("All", "Все") },
            { id: "OVERDUE", label: tr("Overdue", "Просроченные") },
            { id: "UPCOMING", label: tr("Upcoming Deadlines", "Скоро дедлайн") },
            { id: "PENDING_REVIEW", label: tr("Submitted", "Сданы") },
            { id: "COMPLETED", label: tr("Approved", "Принятые") },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`${adminStyles.filterPill} ${
                quickFilter === pill.id ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => {
                setQuickFilter(pill.id);
                setStatusFilter("ALL");
                setPage(1);
              }}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className={styles.searchAndSelect}>
          <WiseSelect
            ariaLabel={tr("Filter by status", "Фильтр по статусу")}
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val);
              if (val !== "ALL") setQuickFilter("ALL");
              setPage(1);
            }}
            options={[
              { value: "ALL", label: tr("All Statuses", "Все статусы") },
              ...ASSIGNMENT_STATUS_OPTIONS.map((o) => ({
                value: o.value,
                label: translateStatus(o.label),
              })),
            ]}
            style={{ minWidth: 150 }}
          />
          <div className={adminStyles.searchInputWrap} style={{ maxWidth: 230 }}>
            <Search size={14} />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr("Search assignments or students...", "Поиск заданий или студентов...")}
            />
          </div>
        </div>
      </div>

      {error ? (
        <div className={adminStyles.emptyState}>
          <h3>{tr("Could not load assignments", "Не удалось загрузить задания")}</h3>
          <p>{error}</p>
          <button
            type="button"
            className={adminStyles.secondaryButton}
            onClick={refresh}
          >
            {tr("Retry", "Повторить")}
          </button>
        </div>
      ) : loading && assignments.length === 0 ? (
        <div className={adminStyles.emptyState}>
          <ClipboardList size={24} />
          <p>{tr("Loading your assignments...", "Загрузка ваших заданий...")}</p>
        </div>
      ) : assignments.length === 0 ? (
        <div className={adminStyles.emptyState}>
          <ClipboardList size={26} />
          <h3>{tr("No assignments match your filter", "Нет заданий по выбранному фильтру")}</h3>
          <p>
            {tr(
              "Create a new assignment for your students or adjust the filter above.",
              "Создайте новое задание для студентов или измените фильтр выше.",
            )}
          </p>
        </div>
      ) : (
        <>
          <div className={styles.cardsGrid}>
            {assignments.map((item) => {
              const urgency = getDeadlineUrgency(item);
              const canManage = canManageItem(item);
              const isLockedApproved = item.rawStatus === "APPROVED";
              const deadlineFormatted = formatDeadlineDateTime(
                item.currentDeadlineAt || item.deadline,
                { locale, timeZone: viewerTimezone },
              );
              const createdFormatted = formatDateTimeCompact(item.createdAt, {
                locale,
                timeZone: viewerTimezone,
              });
              const updatedFormatted = formatDateTimeCompact(
                item.updatedAt || item.createdAt,
                { locale, timeZone: viewerTimezone },
              );

              return (
                <article
                  key={item.id}
                  className={`${styles.card} ${
                    urgency.isOverdue
                      ? styles.cardOverdue
                      : urgency.isUpcoming
                        ? styles.cardUpcoming
                        : ""
                  }`}
                >
                  <div className={styles.cardTop}>
                    <h3 className={styles.cardTitle}>{item.title}</h3>
                    <StatusBadge value={item.status} />
                  </div>

                  <div className={styles.badgeRow}>
                    <span className={priorityBadgeClass(item.rawPriority)}>
                      {tr("Priority:", "Приоритет:")}{" "}
                      {translateStatus(item.priority)}
                    </span>
                    {urgency.isOverdue && (
                      <span className={styles.overduePill}>
                        <AlertTriangle size={11} />
                        {tr("Overdue", "Просрочено")}
                      </span>
                    )}
                    {urgency.isUpcoming && (
                      <span className={styles.upcomingPill}>
                        <Clock size={11} />
                        {tr("Due Soon", "Скоро срок")}
                      </span>
                    )}
                    {item.category && (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeGray}`}>
                        {item.category}
                      </span>
                    )}
                  </div>

                  <p className={styles.description}>
                    {item.description ||
                      item.personalInstruction ||
                      tr("No description provided.", "Описание не указано.")}
                  </p>

                  <div className={styles.metaGrid}>
                    <div className={styles.metaItem}>
                      <span className={styles.metaLabel}>
                        <User size={11} /> {tr("Student", "Студент")}
                      </span>
                      <span className={styles.metaValue}>
                        {item.studentId ? (
                          <Link
                            href={`${basePath}/students/${item.studentId}`}
                            className={styles.studentLink}
                          >
                            {item.studentName || item.studentEmail || "Student"}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </span>
                    </div>

                    <div className={styles.metaItem}>
                      <span className={styles.metaLabel}>
                        <CalendarClock size={11} /> {tr("Deadline", "Дедлайн")}
                      </span>
                      <span
                        className={styles.metaValue}
                        style={{
                          color: urgency.isOverdue
                            ? "var(--wise-danger-text)"
                            : urgency.isUpcoming
                              ? "var(--wise-warning-text)"
                              : undefined,
                        }}
                        title={deadlineFormatted}
                      >
                        {deadlineFormatted}
                      </span>
                    </div>

                    <div className={styles.metaItem}>
                      <span className={styles.metaLabel}>
                        {tr("Created", "Создано")}
                      </span>
                      <span className={styles.metaValue}>{createdFormatted}</span>
                    </div>

                    <div className={styles.metaItem}>
                      <span className={styles.metaLabel}>
                        {tr("Last Updated", "Обновлено")}
                      </span>
                      <span className={styles.metaValue}>{updatedFormatted}</span>
                    </div>
                  </div>

                  <div className={styles.cardFooter}>
                    <span className={styles.submissionsHint}>
                      {tr("Submissions:", "Попыток:")}{" "}
                      {item.submissions?.length ?? 0}
                    </span>

                    <div className={styles.cardActions}>
                      <button
                        type="button"
                        className={adminStyles.smallButton}
                        onClick={() => void openReviewModal(item)}
                      >
                        <MessageSquare size={12} />
                        {canManage && !isLockedApproved
                          ? tr("Review", "Проверить")
                          : tr("Submissions", "Работы")}
                      </button>

                      {canManage && !isLockedApproved && (
                        <button
                          type="button"
                          className={adminStyles.iconActionBtn}
                          title={tr("Edit assignment", "Редактировать задание")}
                          onClick={() => openEditModal(item)}
                        >
                          <Pencil size={13} />
                        </button>
                      )}

                      <button
                        type="button"
                        className={adminStyles.iconActionBtn}
                        title={tr("Audit history", "История")}
                        onClick={() => void openHistory(item)}
                      >
                        <History size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {meta.totalPages > 1 && (
            <div className={adminStyles.paginationBar}>
              <span className={adminStyles.paginationRange}>
                {tr(
                  `Page ${meta.page} of ${meta.totalPages} (${meta.total} assignments)`,
                  `Страница ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
                )}
              </span>
              <div className={adminStyles.paginationControls}>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                </button>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                >
                  {tr("Next", "Далее")} <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL: Edit Own Assignment (with Date & Time + Timezone) */}
      {editTarget && (
        <Modal
          title={tr("Edit Assignment", "Редактировать задание")}
          onClose={() => setEditTarget(null)}
          maxWidth={560}
        >
          <form className={adminStyles.formStack} onSubmit={handleEditSubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>
                {modalError}
              </div>
            )}
            <div className={adminStyles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={editForm.title}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={4}
                value={editForm.description}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder={tr(
                  "Add or update assignment description...",
                  "Добавьте или измените описание задания...",
                )}
              />
            </div>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Deadline (Date & Time)", "Дедлайн (дата и время)")}</label>
                <input
                  type="datetime-local"
                  value={editForm.currentDeadlineLocal}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      currentDeadlineLocal: e.target.value,
                    }))
                  }
                />
                <div className={styles.tzNote}>
                  {tr("Timezone:", "Часовой пояс:")} {viewerTimezone}
                </div>
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Priority", "Приоритет")}</label>
                <WiseSelect
                  value={editForm.priority}
                  onChange={(val) =>
                    setEditForm((p) => ({ ...p, priority: val }))
                  }
                  options={PRIORITY_OPTIONS.map((o) => ({
                    value: o.value,
                    label: translateStatus(o.label),
                  }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={editForm.status}
                  onChange={(val) =>
                    setEditForm((p) => ({ ...p, status: val }))
                  }
                  options={ASSIGNMENT_STATUS_OPTIONS.map((o) => ({
                    value: o.value,
                    label: translateStatus(o.label),
                  }))}
                />
              </div>
            </div>
            <div className={adminStyles.formField}>
              <label>
                {tr(
                  "Reschedule Reason (if changing deadline)",
                  "Причина переноса срока",
                )}
              </label>
              <input
                value={editForm.rescheduleReason}
                onChange={(e) =>
                  setEditForm((p) => ({
                    ...p,
                    rescheduleReason: e.target.value,
                  }))
                }
              />
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Personal Instruction", "Персональная инструкция")}</label>
              <textarea
                rows={3}
                value={editForm.personalInstruction}
                onChange={(e) =>
                  setEditForm((p) => ({
                    ...p,
                    personalInstruction: e.target.value,
                  }))
                }
              />
            </div>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
              }}
            >
              <input
                type="checkbox"
                checked={editForm.allowResubmission}
                onChange={(e) =>
                  setEditForm((p) => ({
                    ...p,
                    allowResubmission: e.target.checked,
                  }))
                }
              />
              {tr("Allow student resubmissions", "Разрешить повторную сдачу")}
            </label>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setEditTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={adminStyles.primaryButton}
                disabled={busy}
              >
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Changes", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Review Submissions & Comments */}
      {reviewTarget && (
        <AssignmentReviewModal
          target={reviewTarget}
          onClose={() => setReviewTarget(null)}
          canReview={canManageItem(reviewTarget)}
          readOnlyReason={
            !canManageItem(reviewTarget)
              ? tr(
                  "You can only review assignments you own or are assigned as responsible reviewer.",
                  "Вы можете проверять только задания, которыми владеете или за которые назначены ответственным.",
                )
              : ""
          }
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          commentBody={commentBody}
          setCommentBody={setCommentBody}
          modalError={modalError}
          busy={busy}
          feedbackLabel={
            isCurator
              ? tr("Curator Feedback", "Комментарий куратора")
              : tr("Mentor Feedback", "Комментарий ментора")
          }
          feedbackPlaceholder={tr(
            "Provide feedback or revision instructions...",
            "Введите отзыв или правки...",
          )}
          onReviewDecision={handleReviewDecision}
          onPostComment={handlePostComment}
          locale={locale}
          tr={tr}
        />
      )}

      {/* MODAL: Audit History */}
      {historyModal && (
        <AssignmentHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}

      {/* MODAL: Create / Distribute Assignment */}
      <AssignmentDistributionWizard
        open={showCreateWizard}
        onClose={() => setShowCreateWizard(false)}
        role={role}
        templates={templates}
        categories={categories}
        students={eligibleStudents}
        onSuccess={(res) => {
          setShowCreateWizard(false);
          setFeedback({
            type: "success",
            text: tr(
              `Created ${res?.assignedCount ?? 1} assignment(s).`,
              `Создано заданий: ${res?.assignedCount ?? 1}.`,
            ),
          });
          refresh();
          onMutated?.();
        }}
      />
    </section>
  );
}
