"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  Link2,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import { useLanguage } from "../../i18n/LanguageContext";
import { requestsApi } from "../../lib/services/requestsApi";
import { documentsApi } from "../../lib/services/documentsApi";
import { studentsApi } from "../../lib/services/studentsApi";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";
import { toSafeDownloadUrl, toSafeExternalUrl } from "../../lib/urlSafety";

const PAGE_SIZE = 15;

/**
 * Student Requests to Curator panel (link-only + customizable DB categories + combined filters).
 * Supports:
 * - "student": submit requests with DB category & shareable links, view feedback, resubmit revisions
 * - "primary-curator" | "admin": filter by category/status/date/student, inspect links, approve or request revisions
 * - "secondary-curator": read-only
 */
export default function StudentRequestsPanel({
  studentId = null,
  mode = "student",
  readOnly = false,
  onUpdated,
}) {
  const { language, tr } = useLanguage();
  const isReadOnly = readOnly || mode === "secondary-curator";
  const isStudent = !isReadOnly && mode === "student";
  const canReview =
    !isReadOnly && (mode === "admin" || mode === "primary-curator" || mode === "mentor");

  const [requests, setRequests] = useState([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [categories, setCategories] = useState([]);
  const [studentOptions, setStudentOptions] = useState([]);

  // Database-backed filters
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [studentFilter, setStudentFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Create request modal (Student — link-only + required DB category + recipient role)
  const [createModal, setCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: "",
    categoryId: "",
    targetRole: "BOTH",
    description: "",
    deadlineAt: "",
  });
  const [attachedLinks, setAttachedLinks] = useState([]);
  const [newLinkTitle, setNewLinkTitle] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");

  // Resubmit request modal (Student — link-only)
  const [resubmitTarget, setResubmitTarget] = useState(null);
  const [resubmitForm, setResubmitForm] = useState({
    categoryId: "",
    description: "",
    deadlineAt: "",
  });

  // Review modal (Curator / Admin)
  const [reviewModal, setReviewModal] = useState(null); // { item, decision }
  const [reviewFeedback, setReviewFeedback] = useState("");

  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  // Load DB categories + optional students dropdown for curators/admins
  useEffect(() => {
    let active = true;
    requestsApi
      .listCategories({ includeInactive: mode === "admin" })
      .then((cats) => {
        if (active) setCategories(cats || []);
      })
      .catch(() => {
        if (active) setCategories([]);
      });

    if (
      !studentId &&
      (mode === "admin" ||
        mode === "primary-curator" ||
        mode === "curator" ||
        mode === "mentor")
    ) {
      const fetchStudents =
        mode === "admin"
          ? studentsApi.list({ page: 1, limit: 100 }).then((r) => r?.data || [])
          : mode === "mentor"
            ? mentorsApi
                .getMyStudents({ page: 1, limit: 100 })
                .then((r) => (r?.data || []).map((x) => x.student).filter(Boolean))
            : curatorsApi
                .getMyStudents({ page: 1, limit: 100 })
                .then((r) => (r?.data || []).map((x) => x.student).filter(Boolean));
      fetchStudents
        .then((list) => {
          if (active) setStudentOptions(list);
        })
        .catch(() => {
          if (active) setStudentOptions([]);
        });
    }

    return () => {
      active = false;
    };
  }, [mode, studentId]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const resolvedStudentFilter =
          studentId || (studentFilter !== "ALL" ? studentFilter : undefined);
        const res = await requestsApi.list(
          {
            page,
            limit: PAGE_SIZE,
            studentId: resolvedStudentFilter,
            status: statusFilter === "ALL" ? undefined : statusFilter,
            categoryId: categoryFilter === "ALL" ? undefined : categoryFilter,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            search: debouncedSearch || undefined,
          },
          { signal: controller.signal },
        );
        if (!active || controller.signal.aborted) return;
        setRequests(res.data || []);
        setMeta(res.meta);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load requests.", "Не удалось загрузить запросы."),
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
    studentId,
    studentFilter,
    page,
    statusFilter,
    categoryFilter,
    dateFrom,
    dateTo,
    debouncedSearch,
    reloadTick,
    tr,
  ]);

  const activeCategories = categories.filter((c) => c.isActive);

  async function openCreateModal() {
    setModalError("");
    setCreateForm({
      title: "",
      categoryId: activeCategories[0]?.id || "",
      targetRole: "BOTH",
      description: "",
      deadlineAt: "",
    });
    setAttachedLinks([]);
    setNewLinkTitle("");
    setNewLinkUrl("");
    setCreateModal(true);
  }

  function resolveLinkEntry(rawUrlInput, rawTitleInput) {
    const raw = (rawUrlInput || "").trim();
    if (!raw) return { link: null, error: "" };
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const safe = toSafeExternalUrl(candidate);
    if (!safe) {
      return {
        link: null,
        error: tr(
          "Please enter a valid http(s) link (e.g., https://docs.google.com/...).",
          "Введите корректную ссылку https:// (например, https://docs.google.com/...).",
        ),
      };
    }
    const title =
      (rawTitleInput || "").trim() ||
      (safe.includes("docs.google.com")
        ? "Google Docs"
        : safe.includes("drive.google.com")
          ? "Google Drive"
          : safe.includes("notion.")
            ? "Notion"
            : tr("External Link", "Ссылка"));
    return { link: { title, url: safe }, error: "" };
  }

  function handleAddExternalLink() {
    const { link, error: linkErr } = resolveLinkEntry(newLinkUrl, newLinkTitle);
    if (linkErr) {
      setModalError(linkErr);
      return;
    }
    if (!link) return;
    setModalError("");
    setAttachedLinks((prev) =>
      prev.some((l) => l.url === link.url) ? prev : [...prev, link],
    );
    setNewLinkTitle("");
    setNewLinkUrl("");
  }

  function collectFinalLinks() {
    if (!newLinkUrl.trim()) return { links: attachedLinks, error: "" };
    const { link, error: linkErr } = resolveLinkEntry(newLinkUrl, newLinkTitle);
    if (linkErr) return { links: attachedLinks, error: linkErr };
    if (!link) return { links: attachedLinks, error: "" };
    const merged = attachedLinks.some((l) => l.url === link.url)
      ? attachedLinks
      : [...attachedLinks, link];
    return { links: merged, error: "" };
  }

  async function handleCreateSubmit(e) {
    e.preventDefault();
    if (!createForm.title.trim()) return;
    if (!createForm.categoryId) {
      setModalError(
        tr("Please select a request category.", "Выберите категорию запроса."),
      );
      return;
    }
    const { links: finalLinks, error: linkErr } = collectFinalLinks();
    if (linkErr) {
      setModalError(linkErr);
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.create({
        studentId: studentId || undefined,
        title: createForm.title,
        categoryId: createForm.categoryId,
        targetRole: createForm.targetRole !== "BOTH" ? createForm.targetRole : undefined,
        description: createForm.description,
        deadlineAt: createForm.deadlineAt || undefined,
        links: finalLinks,
      });
      setCreateModal(false);
      setFeedback({
        type: "success",
        text: tr(
          "Request sent for review with deadline notification.",
          "Запрос отправлен на проверку. Уведомление доставлено.",
        ),
      });
      setPage(1);
      reload();
      onUpdated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not submit request.", "Не удалось отправить запрос."),
      );
    } finally {
      setBusy(false);
    }
  }

  function openResubmitModal(item) {
    setModalError("");
    setResubmitForm({
      categoryId: item.categoryId || activeCategories[0]?.id || "",
      description: item.description || "",
      deadlineAt: item.deadline || "",
    });
    setAttachedLinks(
      Array.isArray(item.links)
        ? item.links.map((l) => ({ title: l.title || l.url, url: l.url }))
        : [],
    );
    setNewLinkTitle("");
    setNewLinkUrl("");
    setResubmitTarget(item);
  }

  async function handleResubmit(e) {
    e.preventDefault();
    if (!resubmitTarget) return;
    const { links: finalLinks, error: linkErr } = collectFinalLinks();
    if (linkErr) {
      setModalError(linkErr);
      return;
    }
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.resubmit(resubmitTarget.id, {
        categoryId: resubmitForm.categoryId || undefined,
        description: resubmitForm.description,
        deadlineAt: resubmitForm.deadlineAt || undefined,
        links: finalLinks,
      });
      setResubmitTarget(null);
      setFeedback({
        type: "success",
        text: tr(
          "Updated request resubmitted for review.",
          "Обновлённый запрос отправлен на повторную проверку.",
        ),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Resubmit failed.", "Не удалось пересдать запрос."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (!reviewModal || reviewModal.item.rawStatus === "APPROVED") return;
    setBusy(true);
    setModalError("");
    try {
      await requestsApi.review(reviewModal.item.id, {
        decision: reviewModal.decision,
        feedback: reviewFeedback,
      });
      setReviewModal(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          reviewModal.decision === "APPROVED"
            ? tr("Request approved.", "Запрос утверждён.")
            : tr(
                "Revision requested with feedback.",
                "Запрос отправлен на пересдачу с комментарием.",
              ),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Review failed.", "Не удалось сохранить решение."),
      );
      reload();
      onUpdated?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item) {
    try {
      await requestsApi.archive(item.id);
      setFeedback({
        type: "success",
        text: tr("Request removed.", "Запрос удалён."),
      });
      reload();
      onUpdated?.();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed.", "Ошибка."),
      });
    }
  }

  function renderCategoryBadge(item) {
    if (item.category) {
      const label =
        language === "ru"
          ? item.category.nameRu || item.category.nameEn
          : item.category.nameEn;
      return (
        <span
          className={styles.badge}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "var(--wise-surface)",
            border: "1px solid var(--wise-border)",
            color: "var(--wise-text)",
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: item.category.color || "#0ea5e9",
              flexShrink: 0,
            }}
          />
          {label}
        </span>
      );
    }
    return (
      <span className={`${styles.badge} ${styles.badgeBlue}`}>
        {tr("General Request", "Общий запрос")}
      </span>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {feedback && (
        <div
          role="status"
          style={{
            padding: "11px 16px",
            borderRadius: 12,
            fontSize: 13.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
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
            style={{
              background: "none",
              border: 0,
              cursor: "pointer",
              color: "inherit",
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>
              {mode === "mentor"
                ? tr("Mentor Review Requests", "Запросы ментору")
                : mode === "curator"
                  ? tr("Curator Review Requests", "Запросы куратору")
                  : tr("Student Review Requests", "Запросы на проверку")}
            </h2>
            <p>
              {isStudent
                ? tr(
                    "Send shareable document links and questions with deadlines for curator or mentor feedback and approval.",
                    "Отправляйте ссылки на документы и вопросы куратору или ментору с дедлайном на проверку и утверждение.",
                  )
                : tr(
                    "Filter requests by category, status, date, or student, inspect shared links, and approve or request revisions.",
                    "Фильтруйте запросы по категории, статусу, дате и студенту, проверяйте ссылки и отправляйте фидбек.",
                  )}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={reload}
            >
              <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
            </button>
            {isStudent && (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={openCreateModal}
              >
                <Plus size={14} />{" "}
                {tr("New Review Request", "Новый запрос на проверку")}
              </button>
            )}
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className={styles.filterGroup} style={{ marginBottom: 12, flexWrap: "wrap" }}>
          {[
            { value: "ALL", en: "All", ru: "Все" },
            { value: "PENDING_REVIEW", en: "Pending Review", ru: "Ожидают ответа" },
            { value: "RESUBMITTED", en: "Resubmitted", ru: "Пересданы" },
            { value: "REVISION_REQUIRED", en: "Revision Required", ru: "На пересдачу" },
            { value: "APPROVED", en: "Approved", ru: "Утверждено" },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`${styles.filterPill} ${
                statusFilter === opt.value ? styles.filterPillActive : ""
              }`}
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
            >
              {tr(opt.en, opt.ru)}
            </button>
          ))}
        </div>

        {/* Category, Student, Date & Search Filters */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 10,
            marginBottom: 16,
            alignItems: "end",
          }}
        >
          <div className={styles.formField} style={{ marginBottom: 0 }}>
            <label style={{ fontSize: 11.5 }}>{tr("Category", "Категория")}</label>
            <WiseSelect
              value={categoryFilter}
              onChange={(val) => {
                setCategoryFilter(val);
                setPage(1);
              }}
              options={[
                { value: "ALL", label: tr("All categories", "Все категории") },
                ...categories.map((c) => ({
                  value: c.id,
                  label: language === "ru" ? c.nameRu || c.nameEn : c.nameEn,
                })),
              ]}
            />
          </div>

          {!studentId && studentOptions.length > 0 && (
            <div className={styles.formField} style={{ marginBottom: 0 }}>
              <label style={{ fontSize: 11.5 }}>{tr("Student", "Студент")}</label>
              <WiseSelect
                value={studentFilter}
                onChange={(val) => {
                  setStudentFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "ALL", label: tr("All students", "Все студенты") },
                  ...studentOptions.map((s) => ({
                    value: s.id,
                    label: s.name || s.fullName || s.email || s.id,
                  })),
                ]}
              />
            </div>
          )}

          <div className={styles.formField} style={{ marginBottom: 0 }}>
            <label style={{ fontSize: 11.5 }}>{tr("From date", "С даты")}</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className={styles.formField} style={{ marginBottom: 0 }}>
            <label style={{ fontSize: 11.5 }}>{tr("To date", "По дату")}</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className={styles.formField} style={{ marginBottom: 0 }}>
            <label style={{ fontSize: 11.5 }}>{tr("Search", "Поиск")}</label>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <Search size={14} style={{ position: "absolute", left: 10, color: "var(--wise-muted)" }} />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={tr("Title or note...", "Тема или текст...")}
                style={{ paddingLeft: 30, width: "100%" }}
              />
            </div>
          </div>
        </div>

        {loading && requests.length === 0 ? (
          <div className={styles.emptyState}>
            <p>{tr("Loading requests...", "Загрузка запросов...")}</p>
          </div>
        ) : error ? (
          <div className={styles.emptyState}>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={reload}>
              <RefreshCw size={14} /> {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : requests.length === 0 ? (
          <div className={styles.emptyState}>
            <Send size={26} />
            <h3>{tr("No requests yet", "Запросов пока нет")}</h3>
            <p>
              {isStudent
                ? tr(
                    "Need your essay checked or a document reviewed? Send a request with your files and target deadline.",
                    "Нужно проверить эссе или документ? Создайте запрос, прикрепите файлы и укажите дедлайн.",
                  )
                : tr(
                    "No requests match the current filter.",
                    "По выбранному фильтру запросов нет.",
                  )}
            </p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {requests.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  border: "1px solid var(--wise-border, #e2e8f0)",
                  background: "var(--wise-surface-alt, #f8fafc)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong
                        style={{
                          fontSize: 15.5,
                          color: "var(--wise-text, #111c33)",
                        }}
                      >
                        {item.title}
                      </strong>
                      <StatusBadge value={item.status} />
                      {renderCategoryBadge(item)}
                      {item.targetRole && (
                        <CreatorRoleBadge
                          role={item.targetRole}
                          name={
                            item.targetRole === "MENTOR"
                              ? item.mentorName
                              : item.targetRole === "CURATOR"
                                ? item.curatorName
                                : ""
                          }
                          prefix={tr("To:", "Кому:")}
                          compact
                        />
                      )}
                      {item.revisionCount > 0 && (
                        <span className={`${styles.badge} ${styles.badgeMuted}`}>
                          {tr("Resubmitted", "Пересдач")}: {item.revisionCount}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "var(--wise-muted, #64748b)",
                        marginTop: 5,
                        display: "flex",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      {!studentId && item.studentName && (
                        <span>
                          <strong>{tr("Student:", "Студент:")}</strong>{" "}
                          {item.studentName}
                        </span>
                      )}
                      {item.curatorName && (
                        <span>
                          {tr("Curator:", "Куратор:")} {item.curatorName}
                        </span>
                      )}
                      {item.mentorName && (
                        <span>
                          {tr("Mentor:", "Ментор:")} {item.mentorName}
                        </span>
                      )}
                      {item.deadline && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <CalendarClock size={12} /> {tr("Deadline:", "Дедлайн:")}{" "}
                          {item.deadline}
                        </span>
                      )}
                      {item.submittedDate && (
                        <span>
                          {tr("Sent:", "Отправлено:")} {item.submittedDate}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.rowActions} style={{ flexWrap: "wrap" }}>
                    {isStudent &&
                      (item.rawStatus === "REVISION_REQUIRED" ||
                        item.rawStatus === "PENDING_REVIEW" ||
                        item.rawStatus === "RESUBMITTED") && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => openResubmitModal(item)}
                        >
                          <RotateCcw size={13} />{" "}
                          {item.rawStatus === "REVISION_REQUIRED"
                            ? tr("Resubmit", "Пересдать")
                            : tr("Update Request", "Обновить")}
                        </button>
                      )}
                    {isStudent &&
                      (item.rawStatus === "PENDING_REVIEW" ||
                        item.rawStatus === "PENDING") && (
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        onClick={() => handleDelete(item)}
                        title={tr("Cancel request", "Удалить запрос")}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    {canReview &&
                      item.canReview !== false &&
                      item.rawStatus !== "APPROVED" &&
                      item.rawStatus !== "ARCHIVED" && (
                      <>
                        <button
                          type="button"
                          className={styles.smallButton}
                          style={{
                            borderColor: "var(--wise-success-border)",
                            color: "var(--wise-success-text)",
                          }}
                          onClick={() => {
                            setModalError("");
                            setReviewFeedback(item.curatorFeedback || "");
                            setReviewModal({ item, decision: "APPROVED" });
                          }}
                        >
                          <CheckCircle2 size={13} /> {tr("Approve", "Утвердить")}
                        </button>
                        <button
                          type="button"
                          className={styles.smallButton}
                          style={{
                            borderColor: "var(--wise-warning-border)",
                            color: "var(--wise-warning-text)",
                          }}
                          onClick={() => {
                            setModalError("");
                            setReviewFeedback(item.curatorFeedback || "");
                            setReviewModal({ item, decision: "REVISION_REQUIRED" });
                          }}
                        >
                          <RotateCcw size={13} />{" "}
                          {tr("Revision / Resubmit", "На пересдачу")}
                        </button>
                      </>
                    )}
                    {canReview &&
                      item.canReview === false &&
                      item.rawStatus !== "APPROVED" && (
                        <span
                          className={`${styles.badge} ${styles.badgeGray}`}
                          title={tr(
                            "Addressed to another staff role (read-only)",
                            "Адресован другому специалисту (только чтение)",
                          )}
                        >
                          <Lock size={11} /> {tr("Read-only", "Только чтение")}
                        </span>
                      )}
                  </div>
                </div>

                {item.description && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 13.5,
                      color: "var(--wise-text, #1e293b)",
                      lineHeight: 1.5,
                    }}
                  >
                    {item.description}
                  </p>
                )}

                {(item.attachments.length > 0 || (item.links && item.links.length > 0)) && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {item.attachments.map((att) => {
                      const safeDownload = toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(att.documentId));
                      if (!safeDownload) return null;
                      return (
                        <a
                          key={att.id || att.documentId}
                          href={safeDownload}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.smallButton}
                          style={{ textDecoration: "none" }}
                        >
                          <Paperclip size={12} /> {att.title}{" "}
                          <ExternalLink size={11} />
                        </a>
                      );
                    })}
                    {(item.links || []).map((lnk, idx) => {
                      const safeUrl = toSafeExternalUrl(lnk.url);
                      if (!safeUrl) return null;
                      return (
                        <a
                          key={`lnk-${idx}-${safeUrl}`}
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.smallButton}
                          style={{ textDecoration: "none" }}
                        >
                          <Link2 size={12} /> {lnk.title || safeUrl}{" "}
                          <ExternalLink size={11} />
                        </a>
                      );
                    })}
                  </div>
                )}

                {item.curatorFeedback && (
                  <div
                    style={{
                      padding: "9px 12px",
                      borderRadius: 10,
                      background:
                        item.rawStatus === "APPROVED"
                          ? "rgba(22, 163, 74, 0.08)"
                          : "rgba(217, 119, 6, 0.09)",
                      border: "1px solid var(--wise-border, #dce5f2)",
                      fontSize: 13,
                      color: "var(--wise-text, #1e293b)",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                    }}
                  >
                    <MessageSquare size={15} style={{ marginTop: 2, flexShrink: 0 }} />
                    <div>
                      <strong>
                        {tr("Review Feedback:", "Комментарий проверки:")}
                      </strong>{" "}
                      {item.curatorFeedback}
                      {item.reviewedByName && (
                        <div style={{ marginTop: 4 }}>
                          <CreatorRoleBadge
                            role={item.reviewedByRole}
                            name={item.reviewedByName}
                            prefix={tr("Reviewed by", "Проверил(а)")}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {meta.totalPages > 1 && (
              <div className={styles.paginationBar} style={{ marginTop: 8 }}>
                <span>
                  {tr(
                    `Page ${meta.page} of ${meta.totalPages} (${meta.total} total)`,
                    `Страница ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
                  )}
                </span>
                <div className={styles.paginationControls}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={!meta.hasPreviousPage}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={!meta.hasNextPage}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {tr("Next", "Далее")} <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Request Modal (Student — Link-only + DB Category) */}
      {createModal && (
        <Modal
          title={tr("New Review Request", "Новый запрос на проверку")}
          onClose={() => setCreateModal(false)}
          maxWidth={620}
        >
          <form className={styles.formStack} onSubmit={handleCreateSubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formField}>
              <label>{tr("Request Title *", "Тема запроса *")}</label>
              <input
                required
                value={createForm.title}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder={tr(
                  "e.g., Check Common App Personal Statement Draft",
                  "Напр., Проверить черновик мотивационного письма",
                )}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category *", "Категория *")}</label>
                <WiseSelect
                  value={createForm.categoryId}
                  onChange={(val) =>
                    setCreateForm((p) => ({ ...p, categoryId: val }))
                  }
                  options={[
                    ...(activeCategories.length === 0
                      ? [{ value: "", label: tr("No active categories available", "Нет активных категорий") }]
                      : []),
                    ...activeCategories.map((c) => ({
                      value: c.id,
                      label: language === "ru" ? c.nameRu || c.nameEn : c.nameEn,
                      sublabel:
                        language === "ru"
                          ? c.descriptionRu || c.description
                          : c.description,
                    })),
                  ]}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Send Request To", "Кому отправить запрос")}</label>
                <WiseSelect
                  value={createForm.targetRole || "BOTH"}
                  onChange={(val) =>
                    setCreateForm((p) => ({ ...p, targetRole: val }))
                  }
                  options={[
                    {
                      value: "BOTH",
                      label: tr("Both Curator & Mentor (Assigned Staff)", "Куратору и ментору"),
                    },
                    {
                      value: "CURATOR",
                      label: tr("Curator Only", "Только куратору"),
                    },
                    {
                      value: "MENTOR",
                      label: tr("Mentor Only", "Только ментору"),
                    },
                  ]}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Deadline", "Желаемый дедлайн")}</label>
                <input
                  type="date"
                  value={createForm.deadlineAt}
                  onChange={(e) =>
                    setCreateForm((p) => ({ ...p, deadlineAt: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Message / Details", "Описание и детали")}</label>
              <textarea
                rows={4}
                value={createForm.description}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder={tr(
                  "Describe what you would like your curator or mentor to review...",
                  "Опишите, на что обратить внимание при проверке...",
                )}
              />
            </div>

            <div
              role="note"
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--wise-surface-alt)",
                border: "1px solid var(--wise-border)",
                color: "var(--wise-text-secondary)",
                fontSize: 12.5,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <Info size={15} style={{ flexShrink: 0, marginTop: 1, color: "var(--wise-accent-text)" }} />
              <span>
                {tr(
                  "Please share documents using a link. Direct file uploads are not supported for student requests.",
                  "Пожалуйста, делитесь документами через ссылку. Прямая загрузка файлов для запросов студентов не поддерживается.",
                )}
              </span>
            </div>

            <div className={styles.formField}>
              <label>
                {tr(
                  "Shareable Links (Google Drive, Google Docs, Notion, etc.)",
                  "Ссылки на материалы (Google Drive, Google Docs, Notion и др.)",
                )}
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: 8 }}>
                <input
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder={tr("Label (e.g. Essay Draft)", "Название (напр. Эссе)")}
                />
                <input
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://docs.google.com/document/d/..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddExternalLink();
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleAddExternalLink}
                >
                  <Plus size={14} /> {tr("Add Link", "Добавить")}
                </button>
              </div>
              {attachedLinks.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {attachedLinks.map((lnk, idx) => (
                    <span
                      key={`cr-lnk-${idx}`}
                      className={`${styles.badge} ${styles.badgeBlue}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Link2 size={11} />
                      {lnk.title}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setCreateModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy || activeCategories.length === 0}
              >
                <Send size={14} />{" "}
                {busy
                  ? tr("Sending...", "Отправка...")
                  : tr("Send Request", "Отправить запрос")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Resubmit Request Modal (Student — Link-only) */}
      {resubmitTarget && (
        <Modal
          title={`${tr("Resubmit Request", "Пересдать запрос")}: ${resubmitTarget.title}`}
          onClose={() => setResubmitTarget(null)}
          maxWidth={600}
        >
          <form className={styles.formStack} onSubmit={handleResubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <WiseSelect
                  value={resubmitForm.categoryId}
                  onChange={(val) =>
                    setResubmitForm((p) => ({ ...p, categoryId: val }))
                  }
                  options={activeCategories.map((c) => ({
                    value: c.id,
                    label: language === "ru" ? c.nameRu || c.nameEn : c.nameEn,
                  }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Target Deadline", "Дедлайн")}</label>
                <input
                  type="date"
                  value={resubmitForm.deadlineAt}
                  onChange={(e) =>
                    setResubmitForm((p) => ({ ...p, deadlineAt: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Updated Message / Changes Made", "Что было исправлено")}</label>
              <textarea
                rows={4}
                value={resubmitForm.description}
                onChange={(e) =>
                  setResubmitForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>
            <div
              role="note"
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--wise-surface-alt)",
                border: "1px solid var(--wise-border)",
                color: "var(--wise-text-secondary)",
                fontSize: 12.5,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
              }}
            >
              <Info size={15} style={{ flexShrink: 0, marginTop: 1, color: "var(--wise-accent-text)" }} />
              <span>
                {tr(
                  "Please share documents using a link. Direct file uploads are not supported for student requests.",
                  "Пожалуйста, делитесь документами через ссылку. Прямая загрузка файлов для запросов студентов не поддерживается.",
                )}
              </span>
            </div>
            <div className={styles.formField}>
              <label>{tr("Shareable Links (Google Docs, Drive, Notion, etc.)", "Ссылки на материалы")}</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: 8 }}>
                <input
                  value={newLinkTitle}
                  onChange={(e) => setNewLinkTitle(e.target.value)}
                  placeholder={tr("Label", "Название")}
                />
                <input
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  placeholder="https://docs.google.com/..."
                />
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={handleAddExternalLink}
                >
                  <Plus size={14} /> {tr("Add", "Добавить")}
                </button>
              </div>
              {attachedLinks.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {attachedLinks.map((lnk, idx) => (
                    <span
                      key={`rs-lnk-${idx}`}
                      className={`${styles.badge} ${styles.badgeBlue}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <Link2 size={11} />
                      {lnk.title}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedLinks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setResubmitTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy}
              >
                <RotateCcw size={14} />{" "}
                {busy
                  ? tr("Submitting...", "Отправка...")
                  : tr("Submit Revision", "Отправить на проверку")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Curator / Admin Review Modal */}
      {reviewModal && (
        <Modal
          title={
            reviewModal.decision === "APPROVED"
              ? tr("Approve Request", "Утвердить запрос")
              : tr("Request Revision / Resubmit", "Отправить на пересдачу")
          }
          subtitle={reviewModal.item.title}
          onClose={() => setReviewModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleReviewSubmit}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formField}>
              <label>{tr("Feedback for Student", "Комментарий для студента")}</label>
              <textarea
                rows={4}
                required={reviewModal.decision === "REVISION_REQUIRED"}
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr(
                  "Write review comments, edits, or instructions...",
                  "Напишите фидбек, замечания или инструкции для пересдачи...",
                )}
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setReviewModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy
                  ? tr("Saving...", "Сохранение...")
                  : reviewModal.decision === "APPROVED"
                    ? tr("Approve Request", "Утвердить")
                    : tr("Send for Resubmission", "Отправить на пересдачу")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
