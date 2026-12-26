"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Info,
  Link2,
  Paperclip,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Compass,
  Target,
  Upload,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Assignments.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import CreatorRoleBadge from "../../../components/common/CreatorRoleBadge";
import GoogleCalendarConnectPanel from "../../../components/google-calendar/GoogleCalendarConnectPanel";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { toSafeDownloadUrl, toSafeExternalUrl } from "../../../lib/urlSafety";
import { ASSIGNMENT_STATUS_OPTIONS } from "../../../lib/apiMappers";
import {
  formatDeadlineDateTime,
  getDeadlineUrgency,
  getEffectiveTimezone,
} from "../../../lib/deadlineUtils";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import {
  documentsApi,
  validateAssignmentSubmissionFile,
} from "../../../lib/services/documentsApi";

const PAGE_SIZE = 20;

function readAssignmentDraft(taskId) {
  if (typeof window === "undefined" || !taskId) return null;
  try {
    const rawDraft = window.localStorage.getItem(
      `wise_assignment_draft_${taskId}`,
    );
    return rawDraft ? JSON.parse(rawDraft) : null;
  } catch {
    return null;
  }
}

export default function StudentAssignmentsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { locale, tr, translateStatus } = useLanguage();
  const studentId = user?.studentProfileId || null;
  const viewerTimezone = getEffectiveTimezone(user?.timezone);

  const [sidebarOpen, setSidebarOpen] = useState(false);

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
    assigned: 0,
    inProgress: 0,
    requiresCheck: 0,
    submitted: 0,
    underReview: 0,
    revisionRequired: 0,
    pendingReview: 0,
    approved: 0,
    notAccepted: 0,
    overdue: 0,
    missedDeadlines: 0,
    byRole: null,
  });
  const [page, setPage] = useState(1);
  const [ownerTab, setOwnerTab] = useState("ALL"); // "ALL" | "CURATOR" | "MENTOR"
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Student's existing documents for attachment linking
  const [studentDocs, setStudentDocs] = useState([]);

  // Submission & detail modal
  const [activeTask, setActiveTask] = useState(null);
  const [textContent, setTextContent] = useState("");
  const [externalLink, setExternalLink] = useState("");
  const [structuredSummary, setStructuredSummary] = useState("");
  const [structuredHours, setStructuredHours] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [localFiles, setLocalFiles] = useState([]);
  const [commentBody, setCommentBody] = useState("");
  const [togglingItemId, setTogglingItemId] = useState(null);
  const deepLinkHandledRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  // Load student's own documents (for attaching existing documents)
  useEffect(() => {
    if (authLoading || !studentId) return;
    let active = true;
    assignmentsApi
      .listStudentDocuments(studentId)
      .then((docs) => {
        if (active) setStudentDocs(docs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authLoading, studentId]);

  // Load student's own live assignments
  useEffect(() => {
    if (authLoading || !studentId) return;
    let active = true;
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      try {
        const res = await assignmentsApi.list(
          {
            page,
            limit: PAGE_SIZE,
            ownerRole: ownerTab === "ALL" ? undefined : ownerTab,
            status:
              statusFilter === "ALL" || statusFilter === "OVERDUE"
                ? undefined
                : statusFilter,
            overdueOnly: statusFilter === "OVERDUE" ? true : undefined,
            search: debouncedSearch || undefined,
            sortBy: "currentDeadlineAt",
            sortOrder: "asc",
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setAssignments(res.data || []);
        setMeta(res.meta);
        setSummary((prev) => ({ ...prev, ...(res.summary || {}) }));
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
  }, [authLoading, studentId, page, ownerTab, statusFilter, debouncedSearch, reloadTick, tr]);

  async function handleStartTask(task) {
    try {
      await assignmentsApi.start(task.id);
      setNotice({
        type: "success",
        text: tr(`Started "${task.title}".`, `Вы начали выполнение «${task.title}».`),
      });
      reload();
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  const openTaskModal = useCallback(
    async (task) => {
      setModalError("");
      const restored = readAssignmentDraft(task.id);
      setTextContent(restored?.textContent || "");
      setExternalLink(restored?.externalLink || "");
      setStructuredSummary(restored?.structuredSummary || "");
      setStructuredHours(restored?.structuredHours || "");
      setSelectedDocIds([]);
      setLocalFiles([]);
      setCommentBody("");
      setActiveTask(task);
      try {
        const detail = await assignmentsApi.getById(task.id);
        if (detail) {
          setActiveTask((prev) => (prev?.id === task.id ? detail : prev));
        }
      } catch {
        // keep snapshot
      }
    },
    [
      setModalError,
      setTextContent,
      setExternalLink,
      setStructuredSummary,
      setStructuredHours,
      setSelectedDocIds,
      setLocalFiles,
      setCommentBody,
      setActiveTask,
    ],
  );

  useEffect(() => {
    if (deepLinkHandledRef.current || authLoading || !studentId || typeof window === "undefined") return;
    const requestedId = new URLSearchParams(window.location.search).get("assignmentId");
    deepLinkHandledRef.current = true;
    if (!requestedId) return;
    const inList = assignments.find((a) => a.id === requestedId);
    if (inList) {
      Promise.resolve().then(() => openTaskModal(inList));
      return;
    }
    assignmentsApi
      .getById(requestedId)
      .then((detail) => {
        if (detail) void openTaskModal(detail);
      })
      .catch(() => {});
  }, [authLoading, studentId, assignments, openTaskModal]);

  async function handleToggleChecklistItem(item) {
    if (!activeTask?.id || !item?.id || activeTask.rawStatus === "APPROVED") return;
    setTogglingItemId(item.id);
    setModalError("");
    try {
      await assignmentsApi.toggleChecklistItem(
        activeTask.id,
        item.id,
        !item.isCompleted,
      );
      const refreshed = await assignmentsApi.getById(activeTask.id);
      setActiveTask(refreshed);
      reload();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not update checklist item.", "Ошибка обновления пункта чек-листа."),
      );
    } finally {
      setTogglingItemId(null);
    }
  }

  // Persist local submission draft per assignment so students never lose long answers
  useEffect(() => {
    if (!activeTask?.id || typeof window === "undefined") return;
    const key = `wise_assignment_draft_${activeTask.id}`;
    if (!textContent && !externalLink && !structuredSummary && !structuredHours) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore storage errors
      }
      return;
    }
    try {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          textContent,
          externalLink,
          structuredSummary,
          structuredHours,
          savedAt: new Date().toISOString(),
        }),
      );
    } catch {
      // ignore quota errors
    }
  }, [activeTask?.id, textContent, externalLink, structuredSummary, structuredHours]);

  function handleFileInputChange(e) {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;

    const validFiles = [];
    for (const file of picked) {
      const check = validateAssignmentSubmissionFile(file);
      if (!check.valid) {
        setModalError(
          check.code === "FILE_TOO_LARGE"
            ? tr(
                `File "${file.name}" exceeds the 5 MB limit for assignment submissions.`,
                `Файл «${file.name}» превышает лимит 5 МБ для сдачи заданий.`,
              )
            : tr(
                `Unsupported file type for "${file.name}". Allowed: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.`,
                `Неподдерживаемый тип файла «${file.name}». Разрешены: PDF, DOC, DOCX, TXT, RTF, PNG, JPG, WEBP.`,
              ),
        );
        e.target.value = "";
        return;
      }
      validFiles.push({
        file,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        fileSizeBytes: file.size || 0,
      });
    }

    setModalError("");
    setLocalFiles((prev) => [...prev, ...validFiles]);
    e.target.value = "";
  }

  function toggleDocumentSelection(docId) {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  }

  async function handleSubmitWork(e) {
    e.preventDefault();
    if (!activeTask) return;

    const structuredResponse = {};
    if (structuredSummary.trim()) structuredResponse.summary = structuredSummary.trim();
    if (structuredHours.trim()) structuredResponse.hoursSpent = Number(structuredHours) || structuredHours.trim();

    if (
      !textContent.trim() &&
      !externalLink.trim() &&
      Object.keys(structuredResponse).length === 0 &&
      selectedDocIds.length === 0 &&
      localFiles.length === 0
    ) {
      setModalError(
        tr(
          "Please enter a text response, structured summary, external link, or attach a document.",
          "Укажите текстовый ответ, ссылку, заметки или прикрепите документ.",
        ),
      );
      return;
    }

    setBusy(true);
    setModalError("");
    try {
      const uploadedDocIds = [];
      const fallbackAttachments = [];
      for (const item of localFiles) {
        if (item.file) {
          const uploaded = await documentsApi.uploadFile({
            file: item.file,
            studentId,
            title: item.fileName,
            documentType: "OTHER",
            folder: "submissions",
          });
          if (uploaded?.id) uploadedDocIds.push(uploaded.id);
        } else {
          fallbackAttachments.push(item);
        }
      }

      const combinedDocIds = Array.from(
        new Set([...selectedDocIds, ...uploadedDocIds]),
      );

      const res = await assignmentsApi.submitWork(activeTask.id, {
        textContent,
        externalLink,
        structuredResponse,
        documentIds: combinedDocIds,
        attachments: fallbackAttachments,
      });
      setTextContent("");
      setExternalLink("");
      setStructuredSummary("");
      setStructuredHours("");
      setSelectedDocIds([]);
      setLocalFiles([]);
      try {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(`wise_assignment_draft_${activeTask.id}`);
        }
      } catch {
        // ignore
      }
      setActiveTask(null);
      setNotice({
        type: "success",
        text: tr(
          `Submitted attempt #${res.submission?.attemptNumber || ""} for review.`,
          `Попытка №${res.submission?.attemptNumber || ""} отправлена на проверку.`,
        ),
      });
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Submission failed.", "Ошибка отправки."));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddComment(e) {
    e.preventDefault();
    if (!activeTask || !commentBody.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.addComment(activeTask.id, {
        body: commentBody,
        reviewId: activeTask.latestReview?.id,
      });
      setCommentBody("");
      const refreshed = await assignmentsApi.getById(activeTask.id);
      setActiveTask(refreshed);
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadDocument(docId) {
    try {
      const res = await assignmentsApi.getDocumentDownloadUrl(docId);
      const safeUrl = toSafeDownloadUrl(res?.url);
      if (safeUrl) {
        window.open(safeUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Download unavailable.", "Скачивание недоступно."));
    }
  }

  const isInitialLoading = authLoading || (Boolean(studentId) && loading && assignments.length === 0);

  const canSubmitActiveTask =
    activeTask &&
    activeTask.rawStatus !== "APPROVED" &&
    activeTask.rawStatus !== "NOT_ACCEPTED" &&
    (activeTask.submissions.length === 0 || activeTask.allowResubmission);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <Link href="/student/dashboard">{tr("Dashboard", "Главная")}</Link>
            <ChevronRight size={14} />
            <span>{tr("Assignments", "Задания")}</span>
          </div>

          <div className={styles.pageHeading}>
            <div>
              <h1>{tr("Assignments", "Задания")}</h1>
              <p>
                {tr(
                  "View your assigned tasks, deadlines, review feedback, and submit or resubmit work with preserved attempt history.",
                  "Просматривайте назначенные задания, дедлайны, отзывы куратора и ментора и отправляйте работы с сохранением всех попыток.",
                )}
              </p>
            </div>
            <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
              <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
            </button>
          </div>

          {notice && (
            <div
              role="status"
              style={{
                marginBottom: 16,
                padding: "11px 16px",
                borderRadius: 12,
                fontSize: 13.5,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: notice.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
                color: notice.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
                border:
                  notice.type === "error"
                    ? "1px solid var(--wise-danger-border)"
                    : "1px solid var(--wise-success-border)",
              }}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* 4-Card Live KPI Strip */}
          <section className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.blue}`}>
                <ClipboardList size={20} />
              </div>
              <div>
                <span>{tr("Total Assignments", "Всего заданий")}</span>
                <strong>{summary.total}</strong>
              </div>
            </div>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.orange}`}>
                <Clock size={20} />
              </div>
              <div>
                <span>{tr("Assigned / In Progress", "В работе")}</span>
                <strong>{summary.assigned + summary.inProgress}</strong>
              </div>
            </div>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.green}`}>
                <CheckCircle2 size={20} />
              </div>
              <div>
                <span>{tr("Approved", "Одобрено")}</span>
                <strong>{summary.approved}</strong>
              </div>
            </div>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.red}`}>
                <AlertTriangle size={20} />
              </div>
              <div>
                <span>{tr("Overdue / In Review", "Просрочено / Проверка")}</span>
                <strong>{summary.overdue} / {summary.pendingReview}</strong>
              </div>
            </div>
          </section>

          <div style={{ marginBottom: 16 }}>
            <GoogleCalendarConnectPanel returnPath="/student/assignments" />
          </div>

          <section className={styles.contentCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>{tr("Your Assignments", "Ваши задания")}</h2>
                <p>
                  {tr(
                    "All assignments from your Curator and Mentor appear in All, or filter by Curator / Mentor below.",
                    "Все задания от куратора и ментора отображаются во вкладке «Все», либо фильтруйте по автору ниже.",
                  )}
                </p>
              </div>
              <span className={styles.totalCount}>
                {meta.total} {tr("total", "всего")}
              </span>
            </div>

            {/* 3 Clear Tabs: All | Curator Assignments | Mentor Assignments */}
            <div
              className={adminStyles.tabsBar}
              role="tablist"
              aria-label={tr("Assignment owner tabs", "Вкладки по автору задания")}
              style={{ marginBottom: 14 }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={ownerTab === "ALL"}
                className={`${adminStyles.tabBtn} ${ownerTab === "ALL" ? adminStyles.tabBtnActive : ""}`}
                onClick={() => {
                  setAssignments([]);
                  setOwnerTab("ALL");
                  setPage(1);
                }}
              >
                <ClipboardList size={14} />
                {tr("All", "Все")}
                <span className={adminStyles.filterCount}>{summary.total ?? 0}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ownerTab === "CURATOR"}
                className={`${adminStyles.tabBtn} ${ownerTab === "CURATOR" ? adminStyles.tabBtnActive : ""}`}
                onClick={() => {
                  setAssignments([]);
                  setOwnerTab("CURATOR");
                  setPage(1);
                }}
              >
                <UserCheck size={14} />
                {tr("Curator Assignments", "Задания куратора")}
                <span className={adminStyles.filterCount}>
                  {summary.byRole?.CURATOR?.total ?? 0}
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ownerTab === "MENTOR"}
                className={`${adminStyles.tabBtn} ${ownerTab === "MENTOR" ? adminStyles.tabBtnActive : ""}`}
                onClick={() => {
                  setAssignments([]);
                  setOwnerTab("MENTOR");
                  setPage(1);
                }}
              >
                <Compass size={14} />
                {tr("Mentor Assignments", "Задания ментора")}
                <span className={adminStyles.filterCount}>
                  {summary.byRole?.MENTOR?.total ?? 0}
                </span>
              </button>
            </div>

            {(summary.missedDeadlines >= 2 || summary.overdue >= 2) && (
              <div
                role="alert"
                style={{
                  marginBottom: 14,
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <AlertTriangle size={15} />
                <span>
                  {tr(
                    `You have ${summary.missedDeadlines} missed deadline(s) (${summary.overdue} currently overdue). Please submit overdue assignments promptly.`,
                    `Зафиксировано пропущенных дедлайнов: ${summary.missedDeadlines} (просрочено сейчас: ${summary.overdue}). Пожалуйста, сдайте просроченные задания как можно скорее.`,
                  )}
                </span>
              </div>
            )}

            <div className={styles.toolbar}>
              <div className={styles.filters}>
                <button
                  type="button"
                  className={`${styles.filterButton} ${statusFilter === "ALL" ? styles.filterActive : ""}`}
                  onClick={() => {
                    setAssignments([]);
                    setStatusFilter("ALL");
                    setPage(1);
                  }}
                >
                  {tr("All", "Все")} ({summary.total})
                </button>
                {ASSIGNMENT_STATUS_OPTIONS.map((opt) => {
                  const countByStatus = {
                    ASSIGNED: summary.assigned,
                    IN_PROGRESS: summary.inProgress,
                    REQUIRES_CHECK: summary.requiresCheck,
                    SUBMITTED: summary.submitted,
                    UNDER_REVIEW: summary.underReview,
                    REVISION_REQUIRED: summary.revisionRequired,
                    APPROVED: summary.approved,
                    OVERDUE: summary.overdue,
                    NOT_ACCEPTED: summary.notAccepted ?? 0,
                  };
                  const labelByStatus = {
                    ASSIGNED: tr("Assigned", "Назначено"),
                    IN_PROGRESS: tr("In Progress", "В работе"),
                    REQUIRES_CHECK: tr("Requires Check", "Требует проверки"),
                    SUBMITTED: tr("Submitted", "Сдано"),
                    UNDER_REVIEW: tr("Under Review", "На проверке"),
                    REVISION_REQUIRED: tr("Revision Required", "На доработку"),
                    APPROVED: tr("Accepted", "Принято"),
                    OVERDUE: tr("Overdue", "Просрочено"),
                    NOT_ACCEPTED: tr("Not Accepted", "Не принято"),
                  };
                  const count = countByStatus[opt.value] ?? 0;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`${styles.filterButton} ${statusFilter === opt.value ? styles.filterActive : ""}`}
                      onClick={() => {
                        setAssignments([]);
                        setStatusFilter(opt.value);
                        setPage(1);
                      }}
                    >
                      {labelByStatus[opt.value] || translateStatus(opt.label)} ({count})
                    </button>
                  );
                })}
              </div>

              <div className={styles.searchBox}>
                <Search size={16} />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={tr("Search assignments...", "Поиск заданий...")}
                />
              </div>
            </div>

            {error ? (
              <div className={styles.emptyState}>
                <h3>{tr("Unable to load assignments", "Ошибка загрузки")}</h3>
                <p>{error}</p>
                <button type="button" onClick={reload}>
                  {tr("Retry", "Повторить")}
                </button>
              </div>
            ) : isInitialLoading ? (
              <div className={styles.emptyState}>
                <ClipboardList size={32} />
                <h3>{tr("Loading your assignments...", "Загрузка заданий...")}</h3>
              </div>
            ) : !studentId ? (
              <div className={styles.emptyState}>
                <h3>{tr("Student profile not linked.", "Профиль студента не найден.")}</h3>
              </div>
            ) : assignments.length === 0 ? (
              <div className={styles.emptyState}>
                <ClipboardList size={32} />
                <h3>{tr("No assignments found", "Задания не найдены")}</h3>
                <p>
                  {statusFilter !== "ALL" || debouncedSearch
                    ? tr("Try clearing your filters.", "Попробуйте сбросить фильтры.")
                    : tr("Your curator has not assigned any tasks yet.", "Куратор пока не назначил заданий.")}
                </p>
                {(statusFilter !== "ALL" || debouncedSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("ALL");
                      setSearchInput("");
                      setDebouncedSearch("");
                      setPage(1);
                    }}
                  >
                    {tr("Clear filters", "Сбросить фильтры")}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className={styles.assignmentList}>
                  {assignments.map((task) => {
                    const needsRevision = task.rawStatus === "REVISION_REQUIRED";
                    const isNotAccepted = task.rawStatus === "NOT_ACCEPTED";
                    const isOverdueTask = Boolean(task.isOverdue);
                    const isAlert = needsRevision || isOverdueTask || isNotAccepted;
                    const isApproved = task.rawStatus === "APPROVED";
                    const attemptsCount = task.submissions.length;
                    const reviewerRoleLabel =
                      task.latestReview?.reviewerRole === "MENTOR"
                        ? tr("Mentor", "Ментор")
                        : task.latestReview?.reviewerRole === "CURATOR"
                          ? tr("Curator", "Куратор")
                          : task.latestReview?.reviewerRole === "ADMIN"
                            ? tr("Admin", "Админ")
                            : tr("Reviewer", "Проверяющий");
                    return (
                      <article
                        key={task.id}
                        className={styles.assignmentCard}
                        style={
                          isAlert
                            ? { borderColor: "var(--wise-danger-border)", background: "var(--wise-danger-bg)" }
                            : undefined
                        }
                      >
                        <div
                          className={styles.assignmentIcon}
                          style={
                            isAlert
                              ? { background: "var(--wise-danger-bg)", color: "var(--wise-danger-text)" }
                              : undefined
                          }
                        >
                          <FileText size={20} />
                        </div>

                        <div className={styles.assignmentInfo}>
                          <div className={styles.assignmentTitleRow}>
                            <h3
                              onClick={() => openTaskModal(task)}
                              style={{ cursor: "pointer" }}
                            >
                              {task.title}
                            </h3>
                            <CreatorRoleBadge
                              role={task.creatorRole || task.assignedByRole}
                              name={task.assignedByName || task.creatorName}
                              compact
                            />
                            <StatusBadge value={task.status} />
                            <StatusBadge value={task.priority} />
                            {isOverdueTask && task.rawStatus !== "OVERDUE" && (
                              <span className={`${adminStyles.badge} ${adminStyles.badgeDanger}`}>
                                {tr("Overdue", "Просрочено")}
                              </span>
                            )}
                            {needsRevision && (
                              <span className={`${adminStyles.badge} ${adminStyles.badgeDanger}`}>
                                {tr("Action Needed", "Нужна доработка")}
                              </span>
                            )}
                          </div>

                          {task.description && (
                            <p className={styles.description} style={{ whiteSpace: "pre-wrap" }}>
                              {task.description}
                            </p>
                          )}
                          {task.personalInstruction && (
                            <p
                              className={styles.description}
                              style={{
                                whiteSpace: "pre-wrap",
                                color: "var(--wise-accent-text)",
                                marginTop: task.description ? 4 : undefined,
                              }}
                            >
                              <strong>{tr("Personal Instruction:", "Персональная инструкция:")}</strong>{" "}
                              {task.personalInstruction}
                            </p>
                          )}

                          {isNotAccepted && (
                            <div
                              style={{
                                margin: "8px 0",
                                padding: "9px 12px",
                                borderRadius: 8,
                                background: "var(--wise-surface)",
                                border: "1px solid var(--wise-danger-border)",
                                color: "var(--wise-danger-text)",
                                fontSize: 13,
                              }}
                            >
                              <XCircle size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                              <strong>
                                {tr("Not Accepted", "Не принято")}
                                {task.rejectedByName ? ` (${reviewerRoleLabel} — ${task.rejectedByName})` : ""}:
                              </strong>{" "}
                              {task.rejectionReason || task.feedback || tr("Rejected by reviewer.", "Отклонено проверяющим.")}
                            </div>
                          )}

                          {needsRevision && task.feedback && (
                            <div
                              style={{
                                margin: "8px 0",
                                padding: "9px 12px",
                                borderRadius: 8,
                                background: "var(--wise-danger-bg)",
                                border: "1px solid var(--wise-danger-border)",
                                color: "var(--wise-danger-text)",
                                fontSize: 13,
                              }}
                            >
                              <strong>
                                {reviewerRoleLabel}
                                {task.latestReview?.reviewerName ? ` (${task.latestReview.reviewerName})` : ""}{" "}
                                {tr("Revision Comment:", "— комментарий на доработку:")}
                              </strong>{" "}
                              {task.feedback}
                            </div>
                          )}

                          {isApproved && task.feedback && (
                            <div
                              style={{
                                margin: "8px 0",
                                padding: "9px 12px",
                                borderRadius: 8,
                                background: "var(--wise-success-bg)",
                                border: "1px solid var(--wise-success-border)",
                                color: "var(--wise-success-text)",
                                fontSize: 13,
                              }}
                            >
                              <strong>
                                {reviewerRoleLabel}
                                {task.latestReview?.reviewerName ? ` (${task.latestReview.reviewerName})` : ""}{" "}
                                {tr("Feedback:", "— отзыв:")}
                              </strong>{" "}
                              {task.feedback}
                            </div>
                          )}

                          <div className={styles.assignmentMeta}>
                            <span>{task.category}</span>
                            {task.createdAt && (
                              <span>• {tr("Assigned", "Создано")}: {String(task.createdAt).slice(0, 10)}</span>
                            )}
                            {task.submittedDate && (
                              <span>
                                • {tr("Submitted", "Сдано")}: {task.submittedDate}
                              </span>
                            )}
                            {task.latestReview?.decision && (
                              <span>
                                • {tr("Review", "Проверка")}: {translateStatus(task.latestReview.decision)}
                                {task.latestReview.reviewerName ? ` (${task.latestReview.reviewerName})` : ""}
                              </span>
                            )}
                            <span>
                              • {attemptsCount} {tr("submission attempt(s)", "попыт. сдачи")}
                            </span>
                            {task.goalTitle && (
                              <span>
                                •{" "}
                                <Link
                                  href={`/student/profile?tab=goals${task.goalId ? `&goalId=${task.goalId}` : ""}`}
                                  style={{ color: "var(--wise-accent-text)" }}
                                >
                                  {tr("Goal", "Цель")}: {task.goalTitle}
                                </Link>
                              </span>
                            )}
                            {task.milestoneTitle && (
                              <span>
                                •{" "}
                                <Link
                                  href={`/student/profile?tab=goals${task.goalId ? `&goalId=${task.goalId}` : ""}${task.milestoneId ? `&milestoneId=${task.milestoneId}` : ""}`}
                                  style={{ color: "var(--wise-accent-text)" }}
                                >
                                  {tr("Milestone", "Этап")}: {task.milestoneTitle}
                                </Link>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className={styles.assignmentRight}>
                          {(() => {
                            const urgency = getDeadlineUrgency(task);
                            return (
                              <div
                                className={styles.deadline}
                                style={
                                  urgency.isOverdue
                                    ? { color: "var(--wise-danger-text)", fontWeight: 700 }
                                    : urgency.isUpcoming
                                      ? { color: "var(--wise-warning-text)", fontWeight: 700 }
                                      : undefined
                                }
                              >
                                <CalendarDays size={14} />
                                <span>
                                  {formatDeadlineDateTime(
                                    task.currentDeadlineAt || task.deadline,
                                    { locale, timeZone: viewerTimezone },
                                  )}
                                </span>
                              </div>
                            );
                          })()}

                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            {task.rawStatus === "ASSIGNED" && (
                              <button
                                type="button"
                                className={adminStyles.smallButton}
                                onClick={() => handleStartTask(task)}
                              >
                                <Play size={12} /> {tr("Start Task", "Начать")}
                              </button>
                            )}
                            <button
                              type="button"
                              className={adminStyles.primaryButton}
                              style={needsRevision ? { background: "#dc2626" } : undefined}
                              onClick={() => openTaskModal(task)}
                            >
                              {needsRevision ? (
                                <>
                                  <RotateCcw size={14} /> {tr("Resubmit", "Пересдать")}
                                </>
                              ) : isApproved ? (
                                tr("View Submission", "Просмотр")
                              ) : attemptsCount > 0 ? (
                                tr("View / Resubmit", "Просмотр / Пересдать")
                              ) : (
                                tr("Submit Work", "Сдать работу")
                              )}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {meta.totalPages > 1 && (
                  <div className={adminStyles.paginationBar} style={{ marginTop: 18 }}>
                    <span>
                      {tr(
                        `Page ${meta.page} of ${meta.totalPages}`,
                        `Страница ${meta.page} из ${meta.totalPages}`,
                      )}
                    </span>
                    <div className={adminStyles.paginationControls}>
                      <button
                        type="button"
                        className={adminStyles.smallButton}
                        disabled={!meta.hasPreviousPage}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                      </button>
                      <button
                        type="button"
                        className={adminStyles.smallButton}
                        disabled={!meta.hasNextPage}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        {tr("Next", "Далее")} <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          <div className={styles.bottomNote}>
            <span>
              {tr(
                "Need clarification on an assignment?",
                "Нужны уточнения по заданию?",
              )}
            </span>{" "}
            <Link href="/student">{tr("View your profile & curator details", "Перейти в профиль")}</Link>.
          </div>
        </div>
      </main>

      {/* Submission, History & Review Feedback Modal */}
      {activeTask && (
        <Modal
          title={activeTask.title}
          subtitle={`${tr("Deadline", "Дедлайн")}: ${activeTask.deadline || "—"} · ${translateStatus(activeTask.status)}`}
          onClose={() => setActiveTask(null)}
          maxWidth={680}
        >
          <div className={adminStyles.formStack}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}

            {(activeTask.goalTitle || activeTask.milestoneTitle) && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 10,
                  alignItems: "center",
                  fontSize: 12.5,
                  padding: "8px 12px",
                  borderRadius: 9,
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                }}
              >
                <Target size={14} color="var(--wise-accent-text)" />
                {activeTask.goalTitle && (
                  <Link
                    href={`/student/profile?tab=goals${activeTask.goalId ? `&goalId=${activeTask.goalId}` : ""}`}
                    style={{ color: "var(--wise-accent-text)", fontWeight: 600, textDecoration: "none" }}
                  >
                    {tr("Goal", "Цель")}: {activeTask.goalTitle}
                  </Link>
                )}
                {activeTask.milestoneTitle && (
                  <Link
                    href={`/student/profile?tab=goals${activeTask.goalId ? `&goalId=${activeTask.goalId}` : ""}${activeTask.milestoneId ? `&milestoneId=${activeTask.milestoneId}` : ""}`}
                    style={{ color: "var(--wise-accent-text)", fontWeight: 600, textDecoration: "none" }}
                  >
                    → {tr("Milestone", "Этап")}: {activeTask.milestoneTitle}
                  </Link>
                )}
              </div>
            )}

            {(activeTask.description || activeTask.instructions || activeTask.personalInstruction || activeTask.submissionRequirements) && (
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--wise-surface-alt)", border: "1px solid var(--wise-border)", fontSize: 13 }}>
                {activeTask.description && (
                  <p style={{ margin: 0, color: "var(--wise-text)", whiteSpace: "pre-wrap" }}>{activeTask.description}</p>
                )}
                {activeTask.instructions && (
                  <p style={{ margin: activeTask.description ? "6px 0 0" : 0, color: "var(--wise-text-secondary)", whiteSpace: "pre-wrap" }}>
                    <strong>{tr("Instructions:", "Инструкции:")}</strong> {activeTask.instructions}
                  </p>
                )}
                {activeTask.personalInstruction && (
                  <p style={{ margin: activeTask.description || activeTask.instructions ? "6px 0 0" : 0, color: "var(--wise-accent-text)", whiteSpace: "pre-wrap" }}>
                    <strong>{tr("Personal Instruction:", "Персональная инструкция:")}</strong>{" "}
                    {activeTask.personalInstruction}
                  </p>
                )}
                {activeTask.submissionRequirements && (
                  <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--wise-muted)", whiteSpace: "pre-wrap" }}>
                    <strong>{tr("Submission Requirements:", "Требования к сдаче:")}</strong>{" "}
                    {activeTask.submissionRequirements}
                  </p>
                )}
              </div>
            )}

            {Array.isArray(activeTask.externalLinks) && activeTask.externalLinks.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {activeTask.externalLinks.map((lnk, idx) => (
                  <a
                    key={`ext-${idx}`}
                    href={toSafeExternalUrl(lnk.url) || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={adminStyles.smallButton}
                    style={{ textDecoration: "none" }}
                  >
                    <Link2 size={12} /> {lnk.title || lnk.url}
                  </a>
                ))}
              </div>
            )}

            {Array.isArray(activeTask.checklistItems) && activeTask.checklistItems.length > 0 && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--wise-border)",
                  background: "var(--wise-surface-alt)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <strong style={{ fontSize: 12.5 }}>
                  {tr("Assignment Checklist", "Чек-лист задания")} (
                  {activeTask.checklistItems.filter((i) => i.isCompleted).length}/
                  {activeTask.checklistItems.length})
                </strong>
                {activeTask.checklistItems.map((item) => (
                  <label
                    key={item.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 13,
                      cursor: activeTask.rawStatus === "APPROVED" ? "default" : "pointer",
                      color: item.isCompleted ? "var(--wise-muted)" : "var(--wise-text)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(item.isCompleted)}
                      disabled={activeTask.rawStatus === "APPROVED" || togglingItemId === item.id}
                      onChange={() => handleToggleChecklistItem(item)}
                    />
                    <span style={{ textDecoration: item.isCompleted ? "line-through" : "none" }}>
                      {item.title}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {activeTask.rawStatus === "REVISION_REQUIRED" && activeTask.feedback && (
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                <strong>{tr("Revision Feedback:", "Комментарий на доработку:")}</strong>{" "}
                {activeTask.feedback}
              </div>
            )}

            {canSubmitActiveTask ? (
              <form className={adminStyles.formStack} onSubmit={handleSubmitWork}>
                <div className={adminStyles.formField}>
                  <label>{tr("Text Response", "Текстовый ответ")}</label>
                  <textarea
                    rows={4}
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    placeholder={tr(
                      "Write your response, essay draft, or summary of work completed...",
                      "Введите текст ответа, черновик эссе или описание выполненной работы...",
                    )}
                  />
                </div>

                <div className={adminStyles.formField}>
                  <label>{tr("External Link (Google Docs, GitHub, Drive)", "Внешняя ссылка (Google Docs, GitHub, Drive)")}</label>
                  <input
                    type="url"
                    value={externalLink}
                    onChange={(e) => setExternalLink(e.target.value)}
                    placeholder="https://docs.google.com/..."
                  />
                </div>

                <div className={adminStyles.formGrid}>
                  <div className={adminStyles.formField}>
                    <label>{tr("Self-Check / Key Takeaways (Structured)", "Ключевые выводы (структурировано)")}</label>
                    <input
                      value={structuredSummary}
                      onChange={(e) => setStructuredSummary(e.target.value)}
                      placeholder={tr("e.g. Drafted 620 words, checked rubric", "Напр.: 620 слов, проверено по критериям")}
                    />
                  </div>
                  <div className={adminStyles.formField}>
                    <label>{tr("Hours Spent (optional)", "Затрачено часов")}</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={structuredHours}
                      onChange={(e) => setStructuredHours(e.target.value)}
                      placeholder="2.5"
                    />
                  </div>
                </div>

                {studentDocs.length > 0 && (
                  <div className={adminStyles.formField}>
                    <label>{tr("Attach Existing Uploaded Documents", "Прикрепить загруженные документы")}</label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {studentDocs.map((doc) => {
                        const selected = selectedDocIds.includes(doc.id);
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            className={selected ? adminStyles.primaryButton : adminStyles.smallButton}
                            onClick={() => toggleDocumentSelection(doc.id)}
                          >
                            <Paperclip size={12} /> {doc.title || doc.originalFileName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className={adminStyles.formField}>
                  <label>{tr("Attach Files (max 5 MB per file)", "Прикрепить файлы (макс. 5 МБ на файл)")}</label>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "10px 14px",
                      border: "1px dashed var(--wise-border-strong)",
                      borderRadius: 10,
                      cursor: "pointer",
                      fontSize: 13,
                      color: "var(--wise-text)",
                      background: "var(--wise-surface-alt)",
                    }}
                  >
                    <Upload size={15} />
                    {tr("Choose files (max 5 MB)", "Выбрать файлы (до 5 МБ)")}
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.txt,.rtf,.png,.jpg,.jpeg,.webp"
                      style={{ display: "none" }}
                      onChange={handleFileInputChange}
                    />
                  </label>
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 12,
                      color: "var(--wise-muted)",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 6,
                    }}
                  >
                    <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      {tr(
                        "Tip: We recommend submitting files through a shareable link whenever possible. This makes it easier for your Curator or Mentor to access and review your work.",
                        "Совет: по возможности рекомендуем прикреплять работы через общую ссылку (Google Drive, Google Docs, Notion). Это упрощает куратору и ментору доступ и проверку.",
                      )}
                    </span>
                  </div>
                  {localFiles.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                      {localFiles.map((f, idx) => (
                        <span key={`${f.fileName}-${idx}`} className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                          <Paperclip size={11} /> {f.fileName}
                          <button
                            type="button"
                            onClick={() =>
                              setLocalFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0, marginLeft: 4 }}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className={adminStyles.modalActions}>
                  <button type="button" className={adminStyles.secondaryButton} onClick={() => setActiveTask(null)}>
                    {tr("Close", "Закрыть")}
                  </button>
                  <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
                    <Send size={14} />
                    {busy
                      ? tr("Submitting...", "Отправка...")
                      : activeTask.submissions.length > 0
                        ? tr("Submit New Attempt", "Отправить новую попытку")
                        : tr("Submit Assignment", "Сдать задание")}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--wise-surface-alt)", border: "1px solid var(--wise-border)", fontSize: 13, color: "var(--wise-muted)" }}>
                {activeTask.rawStatus === "APPROVED"
                  ? tr("This assignment is approved and locked.", "Это задание одобрено и закрыто.")
                  : tr("Resubmissions are disabled for this assignment.", "Пересдача для этого задания отключена.")}
              </div>
            )}

            {/* Preserved Submission History */}
            <div style={{ borderTop: "1px solid var(--wise-border)", paddingTop: 12 }}>
              <strong style={{ fontSize: 13 }}>
                {tr("Submission History", "История попыток")} ({activeTask.submissions.length})
              </strong>
              {activeTask.submissions.length === 0 ? (
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--wise-muted)" }}>
                  {tr("No attempts submitted yet.", "Попыток сдачи пока нет.")}
                </p>
              ) : (
                <div className={adminStyles.listStack} style={{ marginTop: 8, maxHeight: 220, overflowY: "auto" }}>
                  {activeTask.submissions.map((sub) => (
                    <div key={sub.id} className={adminStyles.listItem}>
                      <div style={{ width: "100%" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <strong>{tr("Attempt", "Попытка")} #{sub.attemptNumber}</strong>
                          <span style={{ fontSize: 12, color: sub.isLate ? "var(--wise-danger-text)" : "var(--wise-muted)" }}>
                            {sub.submittedAt ? new Date(sub.submittedAt).toLocaleString() : ""}
                            {sub.isLate ? ` · ${sub.daysLate}d late` : ""}
                          </span>
                        </div>
                        {sub.textContent && (
                          <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--wise-text)", whiteSpace: "pre-wrap" }}>
                            {sub.textContent}
                          </p>
                        )}
                        {sub.structuredResponse && (
                          <div style={{ marginTop: 6, padding: "8px 10px", borderRadius: 8, background: "var(--wise-surface)", border: "1px solid var(--wise-border)", fontSize: 12 }}>
                            {Object.entries(sub.structuredResponse).map(([k, v]) => (
                              <div key={k}>
                                <strong>{k}:</strong> {typeof v === "object" ? JSON.stringify(v) : String(v)}
                              </div>
                            ))}
                          </div>
                        )}
                        {toSafeExternalUrl(sub.externalLink) && (
                          <a
                            href={toSafeExternalUrl(sub.externalLink)}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5, color: "var(--wise-accent-text)", marginTop: 6 }}
                          >
                            <ExternalLink size={12} /> {sub.externalLink}
                          </a>
                        )}
                        {sub.attachments.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {sub.attachments.map((att) =>
                              att.documentId ? (
                                <button
                                  key={att.id}
                                  type="button"
                                  className={adminStyles.smallButton}
                                  onClick={() => handleDownloadDocument(att.documentId)}
                                >
                                  <Paperclip size={11} /> {att.fileName} ({att.size})
                                </button>
                              ) : (
                                <span key={att.id} className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                                  <Paperclip size={11} /> {att.fileName} ({att.size})
                                </span>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Review History */}
            {activeTask.reviews.length > 0 && (
              <div style={{ borderTop: "1px solid var(--wise-border)", paddingTop: 12 }}>
                <strong style={{ fontSize: 13 }}>
                  {tr("Review Feedback History", "История проверок")} ({activeTask.reviews.length})
                </strong>
                <div className={adminStyles.listStack} style={{ marginTop: 8 }}>
                  {activeTask.reviews.map((rev) => (
                    <div key={rev.id} className={adminStyles.listItem}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong>{rev.reviewerName}</strong>
                          <StatusBadge value={rev.decision} />
                          <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                            {rev.reviewedAt ? new Date(rev.reviewedAt).toLocaleString() : ""}
                          </span>
                        </div>
                        {rev.feedback && (
                          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>{rev.feedback}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Comments */}
            <div style={{ borderTop: "1px solid var(--wise-border)", paddingTop: 12 }}>
              <strong style={{ fontSize: 13 }}>
                {tr("Comments", "Комментарии")} ({activeTask.comments.length})
              </strong>
              {activeTask.comments.length > 0 && (
                <div className={adminStyles.listStack} style={{ marginTop: 8 }}>
                  {activeTask.comments.map((c) => (
                    <div key={c.id} className={adminStyles.listItem}>
                      <div>
                        <strong style={{ fontSize: 12.5 }}>{c.authorName}</strong>{" "}
                        <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                          {c.createdAt ? new Date(c.createdAt).toLocaleString() : ""}
                        </span>
                        <p style={{ margin: "3px 0 0", fontSize: 13 }}>{c.body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleAddComment} style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder={tr("Ask a question or add a note...", "Задать вопрос или добавить комментарий...")}
                  style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--wise-border)", background: "var(--wise-input-bg)", color: "var(--wise-text)" }}
                />
                <button type="submit" className={adminStyles.secondaryButton} disabled={busy || !commentBody.trim()}>
                  <Send size={13} /> {tr("Post", "Отправить")}
                </button>
              </form>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
