"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  History,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Target,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { StatusBadge } from "../../app/admin/components/AdminUI";
import FeedbackBanner from "../common/FeedbackBanner";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  GOAL_STAGE_OPTIONS,
  GOAL_STATUS_OPTIONS,
} from "../../lib/apiMappers";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";
import { goalsApi } from "../../lib/services/goalsApi";
import { studentsApi } from "../../lib/services/studentsApi";
import {
  GoalFormModal,
  GoalHistoryModal,
  GoalMilestonesModal,
  GoalReviewModal,
} from "./GoalModals";
import MilestoneDetailModal from "./MilestoneDetailModal";
import MilestoneEditorModal from "./MilestoneEditorModal";
import styles from "./GoalsWorkspace.module.css";

function buildEmptyForm(mode) {
  return {
    studentId: "",
    title: "",
    description: "",
    stage: mode === "curator" || mode === "mentor" ? "ESSAYS_DOCS" : "DISCOVERY",
    priority: mode === "curator" || mode === "mentor" ? "HIGH" : "MEDIUM",
    weight: 20,
    targetDate: "",
    status: "IN_PROGRESS",
    requireSequential: false,
    completionCriteria: "",
    milestonesText: "",
    notes: "",
  };
}

export default function GoalsWorkspace({ mode = "admin" }) {
  const isMentor = mode === "mentor";
  const isCurator = mode === "curator" || isMentor;
  const { locale, tr, translateStatus } = useLanguage();

  const [students, setStudents] = useState([]);
  const [curators, setCurators] = useState([]);
  const [goals, setGoals] = useState([]);
  const [goalsMeta, setGoalsMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [goalsPage, setGoalsPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [studentFilter, setStudentFilter] = useState("All");
  const [curatorFilter, setCuratorFilter] = useState("");
  const [curatorSearch, setCuratorSearch] = useState("");
  const [debouncedCuratorSearch, setDebouncedCuratorSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [stageFilter, setStageFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [modalMode, setModalMode] = useState(null);
  const [form, setForm] = useState(() => buildEmptyForm(mode));
  const [viewGoal, setViewGoal] = useState(null);
  const [milestoneEditor, setMilestoneEditor] = useState(null);
  const [milestoneDetail, setMilestoneDetail] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);
  const [reviewModal, setReviewModal] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setGoalsPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedCuratorSearch(curatorSearch.trim());
      setGoalsPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [curatorSearch]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (isCurator) return;
    let active = true;
    Promise.all([
      studentsApi.list({ page: 1, limit: 100, status: "ACTIVE" }),
      curatorsApi.list({ page: 1, limit: 100 }).catch(() => ({ data: [] })),
    ])
      .then(([stuRes, curRes]) => {
        if (!active) return;
        setStudents(stuRes.data || []);
        setCurators(curRes.data || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isCurator, reloadTick]);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        if (isCurator) {
          const res = isMentor
            ? await mentorsApi.getMyStudents({ page: 1, limit: 100 })
            : await curatorsApi.getMyStudents({ page: 1, limit: 100 });
          if (!active) return;
          const rows = (res.data || []).filter((r) => r.student);
          setStudents(
            rows.map((r) => ({
              ...r.student,
              assignmentRole: r.assignmentRole,
            })),
          );

          const goalResults = await Promise.allSettled(
            rows.map(async (row) => {
              const stu = row.student;
              const gRes = await goalsApi.listByStudent(stu.id);
              return gRes.goals.map((g) => ({
                ...g,
                studentName: stu.name,
                studentEmail: stu.email,
                assignmentRole: row.assignmentRole,
              }));
            }),
          );
          if (!active) return;

          const merged = [];
          for (const r of goalResults) {
            if (r.status === "fulfilled") merged.push(...r.value);
          }
          setGoals(merged);
        } else {
          const res = await goalsApi.list({
            page: goalsPage,
            limit: 20,
            studentId: studentFilter !== "All" ? studentFilter : undefined,
            curatorId: curatorFilter || undefined,
            curatorSearch: debouncedCuratorSearch || undefined,
            status: statusFilter !== "All" ? statusFilter : undefined,
            stage: stageFilter !== "All" ? stageFilter : undefined,
            search: debouncedSearch || undefined,
          });
          if (!active) return;
          setGoals(res.data || []);
          setGoalsMeta(res.meta || { page: 1, limit: 20, total: 0, totalPages: 1 });
        }
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load goals.", "Не удалось загрузить цели."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [
    isCurator,
    isMentor,
    reloadTick,
    tr,
    goalsPage,
    studentFilter,
    curatorFilter,
    debouncedCuratorSearch,
    statusFilter,
    stageFilter,
    debouncedSearch,
  ]);

  const primaryStudents = useMemo(
    () =>
      isMentor
        ? students
        : isCurator
          ? students.filter((s) => s.assignmentRole === "PRIMARY")
          : students,
    [isCurator, isMentor, students],
  );

  const filteredGoals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return goals.filter((goal) => {
      if (!isCurator && studentFilter !== "All" && goal.studentId !== studentFilter) return false;
      if (statusFilter !== "All" && goal.rawStatus !== statusFilter) return false;
      if (!isCurator && stageFilter !== "All" && goal.rawStage !== stageFilter) return false;
      if (q) {
        const hay = `${goal.title} ${goal.stage} ${goal.studentName || ""} ${goal.studentEmail || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [goals, isCurator, search, stageFilter, statusFilter, studentFilter]);

  const completedCount = goals.filter((g) => g.rawStatus === "COMPLETED").length;
  const readyForReviewCount = goals.filter((g) => g.rawStatus === "READY_FOR_REVIEW").length;
  const inProgressCount = goals.filter((g) => g.rawStatus === "IN_PROGRESS").length;

  function canEditGoal(goal) {
    if (isMentor) return true;
    return !isCurator || goal.assignmentRole === "PRIMARY";
  }

  function openCreate() {
    if (isCurator && primaryStudents.length === 0) return;
    setModalError("");
    setForm({
      ...buildEmptyForm(mode),
      studentId:
        !isCurator && studentFilter !== "All"
          ? studentFilter
          : primaryStudents[0]?.id || "",
    });
    setModalMode({ editing: null });
  }

  function openEdit(goal) {
    if (!canEditGoal(goal)) return;
    setModalError("");
    setForm({
      studentId: goal.studentId,
      title: goal.title,
      description: goal.description || "",
      stage: goal.rawStage || (isCurator ? "ESSAYS_DOCS" : "DISCOVERY"),
      priority: goal.rawPriority || "MEDIUM",
      weight: goal.weight ?? 20,
      targetDate: goal.targetDate || "",
      status:
        goal.rawStatus === "COMPLETED"
          ? "READY_FOR_REVIEW"
          : goal.rawStatus || "IN_PROGRESS",
      requireSequential: Boolean(goal.requireSequential),
      completionCriteria: goal.completionCriteria || "",
      milestonesText: "",
      notes: goal.notes || "",
    });
    setModalMode({ editing: goal });
  }

  async function handleSaveGoal(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      if (modalMode?.editing) {
        await goalsApi.update(modalMode.editing.id, {
          title: form.title,
          description: form.description,
          stage: form.stage,
          priority: form.priority,
          weight: Number(form.weight),
          targetDate: form.targetDate,
          status:
            modalMode.editing.rawStatus === "COMPLETED" ? undefined : form.status,
          requireSequential: Boolean(form.requireSequential),
          completionCriteria: form.completionCriteria,
          ...(isCurator ? {} : { notes: form.notes }),
        });
        setFeedback({ type: "success", text: tr("Goal updated.", "Цель обновлена.") });
      } else {
        if (!form.studentId) {
          setModalError(tr("Please select a student.", "Выберите студента."));
          return;
        }
        const milestones = (form.milestonesDraft || [])
          .filter((m) => String(m?.title || "").trim().length > 0)
          .map((m, idx) => ({
            title: String(m.title).trim(),
            dueAt: m.dueAt || form.targetDate || undefined,
            sortOrder: idx,
            newAssignments: [
              {
                ...(m.templateId ? { templateId: m.templateId } : {}),
                title: String(m.taskTitle || m.title).trim(),
                deadlineAt: m.dueAt || form.targetDate || undefined,
                priority: form.priority || "MEDIUM",
              },
            ],
          }));
        await goalsApi.create(form.studentId, {
          title: form.title,
          description: form.description,
          stage: form.stage,
          priority: form.priority,
          weight: Number(form.weight),
          targetDate: form.targetDate,
          requireSequential: Boolean(form.requireSequential),
          completionCriteria: form.completionCriteria,
          ...(isCurator ? {} : { notes: form.notes }),
          ...(milestones.length > 0 ? { milestones } : {}),
        });
        setFeedback({ type: "success", text: tr("Goal created.", "Цель создана.") });
      }
      setModalMode(null);
      reload();
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Could not save goal.", "Ошибка сохранения."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (!reviewModal || reviewModal.goal.rawStatus === "COMPLETED") return;
    setBusy(true);
    setModalError("");
    try {
      await goalsApi.review(reviewModal.goal.id, {
        decision: reviewModal.decision,
        feedback: reviewFeedback,
      });
      setReviewModal(null);
      setReviewFeedback("");
      setFeedback({
        type: "success",
        text:
          reviewModal.decision === "APPROVED"
            ? tr("Goal approved and student progress updated.", "Цель утверждена, прогресс обновлён.")
            : tr("Revision requested.", "Запрошена доработка."),
      });
      reload();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
      reload();
    } finally {
      setBusy(false);
    }
  }

  async function refreshViewGoal(goal) {
    const updated = await goalsApi.getById(goal.id);
    setViewGoal({
      ...updated,
      studentName: goal.studentName,
      studentEmail: goal.studentEmail,
      assignmentRole: goal.assignmentRole,
    });
    reload();
  }

  async function handleToggleMilestone(goal, milestone) {
    if (!canEditGoal(goal) || goal.rawStatus === "COMPLETED" || busy) return;
    setBusy(true);
    try {
      await goalsApi.updateMilestone(goal.id, milestone.id, {
        isCompleted: !milestone.isCompleted,
      });
      await refreshViewGoal(goal);
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveMilestone(goal, milestone) {
    if (!canEditGoal(goal) || busy) return;
    setBusy(true);
    try {
      await goalsApi.archiveMilestone(goal.id, milestone.id);
      await refreshViewGoal(goal);
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(goal) {
    setHistoryModal({ goal, items: [], loading: true });
    try {
      const items = await goalsApi.getHistory(goal.id);
      setHistoryModal({ goal, items, loading: false });
    } catch (err) {
      setHistoryModal({ goal, items: [], loading: false });
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed to load history.", "Не удалось загрузить историю."),
      });
    }
  }

  async function handleArchive(goal) {
    if (!canEditGoal(goal) || busy) return;
    setBusy(true);
    try {
      await goalsApi.archive(goal.id);
      setViewGoal((prev) => (prev?.id === goal.id ? null : prev));
      setFeedback({
        type: "success",
        text: tr(`Archived goal "${goal.title}".`, `Цель «${goal.title}» архивирована.`),
      });
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <section className={adminStyles.pageHeader}>
        <div>
          <div className={adminStyles.eyebrow}>
            <span className={adminStyles.eyebrowDot} />
            {isCurator
              ? tr("INDIVIDUAL ADMISSION PLANS", "ИНДИВИДУАЛЬНЫЕ ПЛАНЫ ПОСТУПЛЕНИЯ")
              : tr("WEIGHTED ROADMAPS & MILESTONES", "ПЛАНЫ ПОСТУПЛЕНИЯ И ЭТАПЫ")}
          </div>
          <h1>{tr("Goals & Plans", "Цели и планы")}</h1>
          <p>
            {isMentor
              ? tr(
                  "Manage weighted admission goals and milestones for your assigned students.",
                  "Управляйте взвешенными целями и этапами для ваших назначенных студентов.",
                )
              : isCurator
                ? tr(
                    "Manage weighted goals for your Primary students; Secondary assignments are read-only.",
                    "Управляйте целями ваших основных студентов; доп. назначения доступны только для чтения.",
                  )
                : tr(
                    "Live PostgreSQL goals, weighted admission roadmaps, milestones, and completion approvals.",
                    "Актуальные цели поступления, приоритеты, этапы и подтверждение выполнения.",
                  )}
          </p>
        </div>

        <div className={adminStyles.headerActions}>
          <button
            type="button"
            className={adminStyles.secondaryButton}
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw size={14} />
            {tr("Refresh", "Обновить")}
          </button>
          {(!isCurator || primaryStudents.length > 0) && (
            <button
              type="button"
              className={adminStyles.primaryButton}
              onClick={openCreate}
              disabled={!isCurator && students.length === 0}
            >
              <Plus size={15} />
              {tr("Create Goal", "Создать цель")}
            </button>
          )}
        </div>
      </section>

      {feedback && (
        <FeedbackBanner
          tone={feedback.type === "error" ? "danger" : "success"}
          message={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <section className={isCurator ? adminStyles.statsGrid3 : adminStyles.statsGrid4}>
        <div className={adminStyles.statCard}>
          <div className={`${adminStyles.statIcon} ${adminStyles.primary}`}>
            <Target size={20} />
          </div>
          <div className={adminStyles.statInfo}>
            <span>
              {isCurator
                ? tr("Assigned Student Goals", "Цели моих студентов")
                : tr("Total Active Goals", "Всего активных целей")}
            </span>
            <strong>{goals.length}</strong>
          </div>
        </div>
        <div className={adminStyles.statCard}>
          <div className={`${adminStyles.statIcon} ${adminStyles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={adminStyles.statInfo}>
            <span>
              {isCurator ? tr("Approved", "Утверждено") : tr("Approved / Completed", "Утверждено")}
            </span>
            <strong>{completedCount}</strong>
          </div>
        </div>
        <div className={adminStyles.statCard}>
          <div className={`${adminStyles.statIcon} ${adminStyles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={adminStyles.statInfo}>
            <span>
              {isCurator
                ? tr("Awaiting Review", "Ожидают проверки")
                : tr("Ready for Review", "Ожидают проверки")}
            </span>
            <strong>{readyForReviewCount}</strong>
          </div>
        </div>
        {!isCurator && (
          <div className={adminStyles.statCard}>
            <div className={`${adminStyles.statIcon} ${adminStyles.purple}`}>
              <Lock size={20} />
            </div>
            <div className={adminStyles.statInfo}>
              <span>{tr("In Progress", "В работе")}</span>
              <strong>{inProgressCount}</strong>
            </div>
          </div>
        )}
      </section>

      <section className={adminStyles.panelFlush}>
        <div className={adminStyles.toolbar}>
          <div className={adminStyles.filterGroup}>
            {!isCurator && (
              <>
                <WiseSelect
                  ariaLabel={tr("Filter by curator", "Фильтр по куратору")}
                  value={curatorFilter}
                  onChange={(val) => {
                    setCuratorFilter(val);
                    setGoalsPage(1);
                  }}
                  options={[
                    { value: "", label: tr("All curators", "Все кураторы") },
                    ...curators.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  className={styles.filterSelect}
                />
                <div className={adminStyles.searchInputWrap} style={{ maxWidth: 190 }}>
                  <Search size={14} />
                  <input
                    type="text"
                    placeholder={tr("Curator name...", "Имя куратора...")}
                    value={curatorSearch}
                    onChange={(e) => setCuratorSearch(e.target.value)}
                  />
                </div>
                {(curatorFilter || curatorSearch) && (
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => {
                      setCuratorFilter("");
                      setCuratorSearch("");
                      setDebouncedCuratorSearch("");
                      setGoalsPage(1);
                    }}
                  >
                    {tr("Clear curator", "Сбросить куратора")}
                  </button>
                )}
                <WiseSelect
                  ariaLabel={tr("Filter by student", "Фильтр по студенту")}
                  value={studentFilter}
                  onChange={(val) => {
                    setStudentFilter(val);
                    setGoalsPage(1);
                  }}
                  options={[
                    { value: "All", label: tr("All students", "Все студенты") },
                    ...students.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                  className={styles.filterSelect}
                />
              </>
            )}

            <WiseSelect
              ariaLabel={tr("Filter by status", "Фильтр по статусу")}
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setGoalsPage(1);
              }}
              options={[
                { value: "All", label: tr("All statuses", "Все статусы") },
                ...GOAL_STATUS_OPTIONS.map((o) => ({
                  value: o.value,
                  label: translateStatus(o.label),
                })),
              ]}
              className={styles.filterSelect}
            />

            {!isCurator && (
              <WiseSelect
                ariaLabel={tr("Filter by stage", "Фильтр по этапу")}
                value={stageFilter}
                onChange={(val) => {
                  setStageFilter(val);
                  setGoalsPage(1);
                }}
                options={[
                  { value: "All", label: tr("All stages", "Все этапы") },
                  ...GOAL_STAGE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
                ]}
                className={styles.filterSelect}
              />
            )}
          </div>

          <div className={adminStyles.controlsRight}>
            <div className={adminStyles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search goals or students...", "Поиск целей или студентов...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error ? (
          <div className={adminStyles.emptyState}>
            <h3>{tr("Could not load goals", "Ошибка загрузки целей")}</h3>
            <p>{error}</p>
            <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : loading ? (
          <div className={adminStyles.emptyState}>
            <Target size={28} />
            <h3>{tr("Loading goals...", "Загрузка целей...")}</h3>
          </div>
        ) : filteredGoals.length === 0 ? (
          <div className={adminStyles.emptyState}>
            <Target size={28} />
            <h3>{tr("No goals found", "Цели не найдены")}</h3>
            <p>
              {isCurator
                ? tr(
                    "No goals match your current filters for assigned students.",
                    "У назначенных вам студентов пока нет целей по выбранным фильтрам.",
                  )
                : students.length === 0
                  ? tr("Create an active student first to assign admission goals.", "Сначала создайте активного студента.")
                  : tr("Create a weighted goal or adjust your filters.", "Создайте цель или измените фильтры.")}
            </p>
          </div>
        ) : (
          <div className={adminStyles.tableWrap}>
            <table className={adminStyles.table}>
              <thead>
                <tr>
                  <th>{tr("Goal", "Цель")}</th>
                  <th>
                    {isCurator && !isMentor
                      ? tr("Student & Role", "Студент и роль")
                      : tr("Student", "Студент")}
                  </th>
                  <th>{tr("Stage & Weight", "Этап и вес")}</th>
                  {!isCurator && <th>{tr("Progress", "Прогресс")}</th>}
                  <th>{tr("Status", "Статус")}</th>
                  <th className={styles.actionsHead}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredGoals.map((g) => {
                  const editable = canEditGoal(g);
                  return (
                    <tr key={g.id}>
                      <td>
                        <strong>{g.title}</strong>
                        <div className={styles.metaSubtext}>
                          {isCurator ? (
                            <>
                              {tr("Draft progress", "Прогресс")}: {g.progress}%
                              {g.targetDate ? ` · ${g.targetDate}` : ""}
                            </>
                          ) : (
                            <>
                              {tr("Milestones", "Этапы")}:{" "}
                              {g.milestones.filter((m) => m.completed).length}/{g.milestones.length}
                              {g.targetDate ? ` · ${g.targetDate}` : ""}
                            </>
                          )}
                        </div>
                      </td>
                      <td>
                        <Link
                          href={
                            isMentor
                              ? `/mentor/students/${g.studentId}`
                              : isCurator
                                ? `/curator/students/${g.studentId}`
                                : `/admin/students/${g.studentId}`
                          }
                          className={styles.studentLink}
                        >
                          {g.studentName}
                        </Link>
                        {!isCurator && g.curatorName && (
                          <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 2 }}>
                            {tr("Curator", "Куратор")}: {g.curatorName}
                          </div>
                        )}
                        {isCurator && !isMentor && (
                          <div className={styles.roleTagWrap}>
                            <span
                              className={`${adminStyles.badge} ${
                                editable ? adminStyles.badgeBlue : adminStyles.badgeGray
                              }`}
                            >
                              {editable
                                ? "PRIMARY"
                                : tr("SECONDARY · Read-only", "SECONDARY · Только чтение")}
                            </span>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>{g.stage}</span>
                        <div className={styles.metaSubtext}>
                          {tr("Weight", "Вес")}: {g.weight}
                          {!isCurator && ` · ${g.priority}`}
                        </div>
                      </td>
                      {!isCurator && (
                        <td>
                          <div className={adminStyles.progressMiniWrap}>
                            <div className={adminStyles.progressMiniTrack}>
                              <div
                                className={adminStyles.progressMiniFill}
                                style={{ width: `${g.progress}%` }}
                              />
                            </div>
                            <span className={adminStyles.progressMiniLabel}>{g.progress}%</span>
                          </div>
                        </td>
                      )}
                      <td>
                        <StatusBadge value={g.status} />
                      </td>
                      <td>
                        <div className={`${adminStyles.rowActions} ${styles.actionsGroupRight}`}>
                          <button
                            type="button"
                            className={adminStyles.smallButton}
                            onClick={() => {
                              setViewGoal(g);
                            }}
                          >
                            <Eye size={13} />
                            {tr("Milestones", "Этапы")}
                          </button>
                          <button
                            type="button"
                            className={adminStyles.iconActionBtn}
                            onClick={() => openHistory(g)}
                            title={tr("Goal history", "История цели")}
                          >
                            <History size={14} />
                          </button>
                          {editable ? (
                            <>
                              {g.rawStatus !== "COMPLETED" && (
                                <button
                                  type="button"
                                  className={adminStyles.smallButton}
                                  onClick={() => {
                                    setModalError("");
                                    setReviewFeedback("");
                                    setReviewModal({ goal: g, decision: "APPROVED" });
                                  }}
                                >
                                  <CheckCircle2 size={13} color="var(--wise-success-text)" />
                                  {tr("Approve", "Утвердить")}
                                </button>
                              )}
                              {g.rawStatus === "READY_FOR_REVIEW" && (
                                <button
                                  type="button"
                                  className={adminStyles.iconActionBtn}
                                  onClick={() => {
                                    setModalError("");
                                    setReviewFeedback("");
                                    setReviewModal({ goal: g, decision: "REVISION_REQUIRED" });
                                  }}
                                  title={tr("Request revision", "На доработку")}
                                >
                                  <RotateCcw size={14} color="var(--wise-warning-text)" />
                                </button>
                              )}
                              <button
                                type="button"
                                className={adminStyles.iconActionBtn}
                                onClick={() => openEdit(g)}
                                title={tr("Edit goal", "Редактировать")}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                                onClick={() => handleArchive(g)}
                                title={tr("Archive goal", "Архивировать")}
                              >
                                <Archive size={14} />
                              </button>
                            </>
                          ) : (
                            <span className={styles.readOnlyTag}>
                              <Lock size={12} />
                              {tr("Read-only", "Только чтение")}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!isCurator && goalsMeta.totalPages > 1 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "12px 16px",
                  borderTop: "1px solid var(--wise-border)",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 12.5, color: "var(--wise-muted)" }}>
                  {tr(
                    `Page ${goalsMeta.page} of ${goalsMeta.totalPages} (${goalsMeta.total} total)`,
                    `Страница ${goalsMeta.page} из ${goalsMeta.totalPages} (всего ${goalsMeta.total})`,
                  )}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    disabled={goalsPage <= 1}
                    onClick={() => setGoalsPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                    {tr("Prev", "Назад")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.secondaryButton}
                    disabled={goalsPage >= goalsMeta.totalPages}
                    onClick={() =>
                      setGoalsPage((p) => Math.min(goalsMeta.totalPages, p + 1))
                    }
                  >
                    {tr("Next", "Вперёд")}
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {modalMode && (
        <GoalFormModal
          mode={mode}
          modalMode={modalMode}
          form={form}
          setForm={setForm}
          students={primaryStudents}
          modalError={modalError}
          busy={busy}
          onSubmit={handleSaveGoal}
          onClose={() => setModalMode(null)}
          tr={tr}
        />
      )}

      {viewGoal && (
        <GoalMilestonesModal
          goal={viewGoal}
          canEdit={canEditGoal(viewGoal)}
          onToggleMilestone={handleToggleMilestone}
          onEditMilestone={(g, m) => setMilestoneEditor({ goal: g, milestone: m })}
          onOpenMilestoneDetail={(g, m) => setMilestoneDetail({ goal: g, milestone: m })}
          onOpenAddMilestone={(g) => setMilestoneEditor({ goal: g, milestone: null })}
          onArchiveMilestone={handleArchiveMilestone}
          onClose={() => setViewGoal(null)}
          tr={tr}
        />
      )}

      <MilestoneDetailModal
        key={milestoneDetail ? `${milestoneDetail.goal?.id}-${milestoneDetail.milestone?.id}` : "closed"}
        open={milestoneDetail}
        mode={
          milestoneDetail?.goal
            ? isMentor
              ? "mentor"
              : canEditGoal(milestoneDetail.goal)
                ? isCurator
                  ? "primary-curator"
                  : "admin"
                : "secondary-curator"
            : "admin"
        }
        onMutated={async () => {
          if (milestoneDetail?.goal) {
            await refreshViewGoal(milestoneDetail.goal);
          } else {
            reload();
          }
        }}
        onClose={() => setMilestoneDetail(null)}
        tr={tr}
        locale={locale}
      />

      <MilestoneEditorModal
        open={milestoneEditor}
        studentId={milestoneEditor?.goal?.studentId}
        canEditMeta={
          milestoneEditor?.goal ? canEditGoal(milestoneEditor.goal) : false
        }
        onSaved={async () => {
          if (milestoneEditor?.goal) {
            await refreshViewGoal(milestoneEditor.goal);
          }
        }}
        onClose={() => setMilestoneEditor(null)}
        tr={tr}
      />

      {reviewModal && (
        <GoalReviewModal
          reviewModal={reviewModal}
          reviewFeedback={reviewFeedback}
          setReviewFeedback={setReviewFeedback}
          modalError={modalError}
          busy={busy}
          onSubmit={handleReviewSubmit}
          onClose={() => setReviewModal(null)}
          tr={tr}
        />
      )}

      {historyModal && (
        <GoalHistoryModal
          historyModal={historyModal}
          onClose={() => setHistoryModal(null)}
          locale={locale}
          tr={tr}
        />
      )}
    </div>
  );
}
