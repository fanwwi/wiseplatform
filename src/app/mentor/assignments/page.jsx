"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  History,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  X,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { StatusBadge } from "../../admin/components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import AssignmentReviewModal from "../../../components/assignments/AssignmentReviewModal";
import AssignmentHistoryModal from "../../../components/assignments/AssignmentHistoryModal";
import AssignmentTemplateGrid from "../../../components/assignments/AssignmentTemplateGrid";
import { useLanguage } from "../../../i18n/LanguageContext";
import { ASSIGNMENT_STATUS_OPTIONS } from "../../../lib/apiMappers";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import AssignmentDistributionWizard from "../../../components/phase5/AssignmentDistributionWizard";

const PAGE_SIZE = 20;

export default function MentorAssignmentsPage() {
  const { locale, tr, translateStatus } = useLanguage();

  const [activeTab, setActiveTab] = useState("tasks");
  const [assignedRows, setAssignedRows] = useState([]);
  const [categories, setCategories] = useState([]);

  const [tasks, setTasks] = useState([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [summary, setSummary] = useState({
    total: 0,
    assigned: 0,
    inProgress: 0,
    pendingReview: 0,
    approved: 0,
    overdue: 0,
  });
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [studentFilter, setStudentFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Task bank templates
  const [templates, setTemplates] = useState([]);
  const [templatesMeta, setTemplatesMeta] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [templatesPage, setTemplatesPage] = useState(1);
  const [templatesSearch, setTemplatesSearch] = useState("");

  // Modals
  const [reviewTarget, setReviewTarget] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [showDistributeWizard, setShowDistributeWizard] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      mentorsApi.getMyStudents({ page: 1, limit: 100 }),
      assignmentsApi.listCategories().catch(() => []),
    ])
      .then(([stuRes, catRes]) => {
        if (!active) return;
        setAssignedRows((stuRes.data || []).filter((r) => r.student));
        setCategories(catRes || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    let active = true;
    assignmentsApi
      .list({
        page,
        limit: PAGE_SIZE,
        status: statusFilter !== "ALL" ? statusFilter : undefined,
        studentId: studentFilter || undefined,
        search: debouncedSearch || undefined,
      })
      .then((res) => {
        if (!active) return;
        setTasks(res.data || []);
        setMeta(res.meta || { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
        if (res.summary) setSummary(res.summary);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assignments.", "Не удалось загрузить задания."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, statusFilter, studentFilter, debouncedSearch, reloadTick, tr]);

  useEffect(() => {
    if (activeTab !== "templates") return;
    let active = true;
    assignmentsApi
      .listTemplates({
        page: templatesPage,
        limit: PAGE_SIZE,
        search: templatesSearch.trim() || undefined,
      })
      .then((res) => {
        if (!active) return;
        setTemplates(res.data || []);
        setTemplatesMeta(res.meta || { page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab, templatesPage, templatesSearch, reloadTick]);

  const assignedStudents = useMemo(
    () => assignedRows.map((r) => r.student).filter(Boolean),
    [assignedRows],
  );

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTOR ASSIGNMENTS", "ЗАДАНИЯ И ПРОВЕРКИ МЕНТОРА")}
          </div>
          <h1>{tr("Assignments & Reviews", "Задания и проверки")}</h1>
          <p>
            {tr(
              "Distribute tasks, review submissions, and track progress for your assigned students.",
              "Назначайте задания, проверяйте работы и отслеживайте прогресс ваших студентов.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={15} />
            {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={assignedStudents.length === 0}
            onClick={() => setShowDistributeWizard(true)}
          >
            <Send size={15} />
            {tr("Assign Task", "Назначить задание")}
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
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 13.5,
          }}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}>
            <X size={14} />
          </button>
        </div>
      )}

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Tasks", "Всего заданий")}</span>
            <strong>{summary.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Review", "На проверке")}</span>
            <strong>{summary.pendingReview}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Approved", "Одобрено")}</span>
            <strong>{summary.approved}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertTriangle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue", "Просрочено")}</span>
            <strong>{summary.overdue}</strong>
          </div>
        </div>
      </section>

      <div className={styles.tabsBar} style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "tasks" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("tasks")}
        >
          <ClipboardList size={15} />
          {tr("Student Assignments", "Задания студентов")}
        </button>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "templates" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("templates")}
        >
          <BookOpen size={15} />
          {tr("Task Bank", "Банк заданий")}
        </button>
      </div>

      {activeTab === "tasks" ? (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div className={styles.filterGroup}>
              <WiseSelect
                ariaLabel={tr("Filter by student", "Фильтр по студенту")}
                value={studentFilter}
                onChange={(val) => {
                  setStudentFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "", label: tr("All assigned students", "Все назначенные студенты") },
                  ...assignedStudents.map((s) => ({ value: s.id, label: s.name })),
                ]}
                style={{ minWidth: 170 }}
              />
              <WiseSelect
                ariaLabel={tr("Filter by status", "Фильтр по статусу")}
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: "ALL", label: tr("All statuses", "Все статусы") },
                  ...ASSIGNMENT_STATUS_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: translateStatus(opt.label),
                  })),
                ]}
                style={{ minWidth: 155 }}
              />
            </div>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search assignments...", "Поиск заданий...")}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>

          {error ? (
            <div className={styles.emptyState}>
              <p>{error}</p>
            </div>
          ) : loading ? (
            <div className={styles.emptyState}>
              <p>{tr("Loading assignments...", "Загрузка заданий...")}</p>
            </div>
          ) : tasks.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={28} />
              <h3>{tr("No assignments found", "Задания не найдены")}</h3>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>{tr("Assignment", "Задание")}</th>
                      <th>{tr("Student", "Студент")}</th>
                      <th>{tr("Deadline", "Дедлайн")}</th>
                      <th>{tr("Status", "Статус")}</th>
                      <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((task) => (
                      <tr key={task.id}>
                        <td>
                          <strong>{task.title}</strong>
                          {task.categoryName && (
                            <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                              {task.categoryName}
                            </div>
                          )}
                        </td>
                        <td>
                          <Link
                            href={`/mentor/students/${task.studentId}`}
                            style={{ color: "var(--wise-accent-text)", fontWeight: 600, textDecoration: "none" }}
                          >
                            {task.studentName || "Student"}
                          </Link>
                        </td>
                        <td>{task.dueDate || "—"}</td>
                        <td>
                          <StatusBadge value={task.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => setReviewTarget(task)}
                            >
                              <MessageSquare size={13} />
                              {tr("Review", "Проверить")}
                            </button>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("History", "История")}
                              onClick={() => setHistoryTarget(task)}
                            >
                              <History size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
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
                      <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                    </button>
                    <button
                      type="button"
                      className={styles.smallButton}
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
        </section>
      ) : (
        <section className={styles.panel}>
          <div className={styles.toolbar} style={{ padding: "0 0 14px" }}>
            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search task bank templates...", "Поиск шаблонов...")}
                value={templatesSearch}
                onChange={(e) => {
                  setTemplatesSearch(e.target.value);
                  setTemplatesPage(1);
                }}
              />
            </div>
          </div>
          <AssignmentTemplateGrid
            templates={templates}
            categories={categories}
            locale={locale}
            readOnly
            onSelectTemplate={() => setShowDistributeWizard(true)}
          />
          {templatesMeta.totalPages > 1 && (
            <div className={styles.paginationBar} style={{ marginTop: 14 }}>
              <span className={styles.paginationRange}>
                {tr(`Page ${templatesMeta.page} of ${templatesMeta.totalPages}`, `Стр. ${templatesMeta.page} из ${templatesMeta.totalPages}`)}
              </span>
              <div className={styles.paginationControls}>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={templatesPage <= 1}
                  onClick={() => setTemplatesPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={templatesPage >= templatesMeta.totalPages}
                  onClick={() => setTemplatesPage((p) => Math.min(templatesMeta.totalPages, p + 1))}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {reviewTarget && (
        <AssignmentReviewModal
          assignment={reviewTarget}
          onClose={() => setReviewTarget(null)}
          onReviewed={() => {
            setReviewTarget(null);
            setFeedback(tr("Review submitted.", "Проверка сохранена."));
            reload();
          }}
        />
      )}

      {historyTarget && (
        <AssignmentHistoryModal
          assignment={historyTarget}
          onClose={() => setHistoryTarget(null)}
        />
      )}

      {showDistributeWizard && (
        <AssignmentDistributionWizard
          open={showDistributeWizard}
          role="CURATOR"
          students={assignedStudents}
          onClose={() => setShowDistributeWizard(false)}
          onDistributed={() => {
            setShowDistributeWizard(false);
            setFeedback(tr("Assignment distributed to selected students.", "Задание назначено выбранным студентам."));
            reload();
          }}
        />
      )}
    </div>
  );
}
