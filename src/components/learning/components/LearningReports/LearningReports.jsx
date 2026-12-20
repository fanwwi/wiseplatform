"use client";

import { Fragment, useMemo } from "react";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import styles from "./LearningReports.module.css";

const STATUS_BADGE_MAP = {
  COMPLETED: "Completed",
  IN_PROGRESS: "In Progress",
  FALLING_BEHIND: "Falling Behind",
  NOT_STARTED: "Not Started",
  NO_ACCESS: "No Access",
};

export default function LearningReports({
  role,
  modules,
  curators = [],
  reports,
  filter,
  onChangeFilter,
  expandedStudentId,
  onToggleStudent,
  onResetAttempts,
  busy,
  timezone = "UTC",
}) {
  const { tr } = useLanguage();
  const isAdmin = role === "ADMIN";

  const availableStages = useMemo(() => {
    const mods = filter.moduleId
      ? modules.filter((m) => m.id === filter.moduleId)
      : modules;
    return mods.flatMap((m) =>
      (m.stages || []).map((s) => ({ id: s.id, title: `${m.title} — ${s.title}` })),
    );
  }, [modules, filter.moduleId]);

  const availableLessons = useMemo(() => {
    const mods = filter.moduleId
      ? modules.filter((m) => m.id === filter.moduleId)
      : modules;
    return mods.flatMap((m) =>
      (m.stages || [])
        .filter((s) => !filter.stageId || s.id === filter.stageId)
        .flatMap((s) =>
          (s.lessons || []).map((l) => ({
            id: l.id,
            title: l.title,
            quizId: l.quiz?.id || null,
          })),
        ),
    );
  }, [modules, filter.moduleId, filter.stageId]);

  const quizByLessonId = useMemo(() => {
    const map = new Map();
    for (const m of modules) {
      for (const s of m.stages || []) {
        for (const l of s.lessons || []) {
          if (l.quiz?.id) map.set(l.id, l.quiz.id);
        }
      }
    }
    return map;
  }, [modules]);

  const students = useMemo(() => {
    const list = reports?.students || [];
    const q = (filter.search || "").trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.studentEmail.toLowerCase().includes(q) ||
        (s.primaryCuratorName || "").toLowerCase().includes(q) ||
        (s.groupLabels || []).some((g) => g.toLowerCase().includes(q)),
    );
  }, [reports, filter.search]);

  const summary = reports?.summary;
  const colSpanCount = isAdmin ? 9 : 8;

  return (
    <div className={styles.root}>
      {summary && (
        <div className={styles.kpiRail}>
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{tr("With Access", "С доступом")}</span>
            <span className={styles.kpiValue}>
              {summary.studentsWithAccess ?? summary.totalStudents}
            </span>
          </div>
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{tr("No Access", "Нет доступа")}</span>
            <span className={styles.kpiValue} style={{ color: "var(--wise-neutral-text)" }}>
              {summary.studentsWithoutAccess ?? 0}
            </span>
          </div>
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{tr("Started", "Начали")}</span>
            <span className={styles.kpiValue} style={{ color: "var(--wise-info-text)" }}>
              {summary.startedStudents ?? 0}
            </span>
          </div>
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{tr("Completed", "Завершили")}</span>
            <span className={styles.kpiValue} style={{ color: "var(--wise-success-text)" }}>
              {summary.completedStudents}
            </span>
          </div>
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{tr("Falling Behind", "Отстают")}</span>
            <span className={styles.kpiValue} style={{ color: "var(--wise-orange-text)" }}>
              {summary.fallingBehindStudents}
            </span>
          </div>
          <div className={styles.kpiCell}>
            <span className={styles.kpiLabel}>{tr("Avg Completion", "Средний прогресс")}</span>
            <span className={styles.kpiValue}>{summary.averageCompletionPercent}%</span>
          </div>
        </div>
      )}

      <section className={styles.surface}>
        <div className={styles.filtersBar}>
          <input
            type="text"
            className={styles.control}
            placeholder={
              isAdmin
                ? tr("Search student, group, or curator...", "Поиск студента, группы или куратора...")
                : tr("Search student or group...", "Поиск студента или группы...")
            }
            value={filter.search}
            onChange={(e) => onChangeFilter({ ...filter, search: e.target.value })}
          />

          <select
            className={styles.control}
            aria-label={tr("Filter by module", "Фильтр по модулю")}
            value={filter.moduleId}
            onChange={(e) =>
              onChangeFilter({
                ...filter,
                moduleId: e.target.value,
                stageId: "",
                lessonId: "",
              })
            }
          >
            <option value="">{tr("All Modules", "Все модули")}</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>

          <select
            className={styles.control}
            aria-label={tr("Filter by stage", "Фильтр по разделу")}
            value={filter.stageId}
            onChange={(e) =>
              onChangeFilter({ ...filter, stageId: e.target.value, lessonId: "" })
            }
          >
            <option value="">{tr("All Stages", "Все разделы")}</option>
            {availableStages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <select
            className={styles.control}
            aria-label={tr("Filter by lesson", "Фильтр по уроку")}
            value={filter.lessonId}
            onChange={(e) => onChangeFilter({ ...filter, lessonId: e.target.value })}
          >
            <option value="">{tr("All Lessons", "Все уроки")}</option>
            {availableLessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>

          {isAdmin && (
            <select
              className={styles.control}
              aria-label={tr("Filter by curator", "Фильтр по куратору")}
              value={filter.curatorId}
              onChange={(e) => onChangeFilter({ ...filter, curatorId: e.target.value })}
            >
              <option value="">{tr("All Curators", "Все кураторы")}</option>
              {curators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || c.fullName}
                </option>
              ))}
            </select>
          )}

          <select
            className={styles.control}
            aria-label={tr("Filter by status", "Фильтр по статусу")}
            value={filter.status}
            onChange={(e) => onChangeFilter({ ...filter, status: e.target.value })}
          >
            <option value="">{tr("All Statuses", "Все статусы")}</option>
            <option value="COMPLETED">{tr("Completed", "Завершено")}</option>
            <option value="IN_PROGRESS">{tr("In Progress", "В процессе")}</option>
            <option value="FALLING_BEHIND">{tr("Falling Behind", "Отстаёт")}</option>
            <option value="NOT_STARTED">{tr("Not Started", "Не начато")}</option>
            <option value="NO_ACCESS">{tr("No Access", "Нет доступа")}</option>
          </select>
        </div>

        {students.length === 0 ? (
          <div className={styles.emptyState}>
            {tr("No student learning records match these filters.", "Нет записей по выбранным фильтрам.")}
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Student", "Студент")}</th>
                  {isAdmin && <th>{tr("Curator", "Куратор")}</th>}
                  <th>{tr("Access", "Доступ")}</th>
                  <th>{tr("Lessons", "Уроки")}</th>
                  <th>{tr("Quizzes", "Квизы")}</th>
                  <th>{tr("Avg Score", "Ср. балл")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th>{tr("Last Activity", "Активность")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {students.map((st) => {
                  const isOpen = expandedStudentId === st.studentId;
                  return (
                    <Fragment key={st.studentId}>
                      <tr>
                        <td>
                          <strong>{st.studentName}</strong>
                          <div className={styles.subText}>
                            {st.studentEmail}
                            {st.groupLabels?.length > 0 ? ` · ${st.groupLabels.join(", ")}` : ""}
                          </div>
                        </td>
                        {isAdmin && <td>{st.primaryCuratorName || "—"}</td>}
                        <td>
                          <StatusBadge value={st.hasAccess ? "Has Access" : "No Access"} />
                          {!filter.moduleId && st.totalModulesCount > 0 && (
                            <div className={styles.subText}>
                              {st.accessibleModulesCount}/{st.totalModulesCount}{" "}
                              {tr("modules", "мод.")}
                            </div>
                          )}
                        </td>
                        <td>
                          {st.hasAccess
                            ? `${st.completedLessons}/${st.totalLessons} (${st.completionPercent}%)`
                            : "—"}
                        </td>
                        <td>
                          {st.hasAccess
                            ? `${st.passedQuizzes}/${st.totalQuizzes} (${st.totalQuizAttempts} ${tr("att.", "поп.")})`
                            : "—"}
                        </td>
                        <td>
                          {st.averageQuizScorePercent != null
                            ? `${st.averageQuizScorePercent}%`
                            : "—"}
                        </td>
                        <td>
                          <StatusBadge
                            value={STATUS_BADGE_MAP[st.statusCategory] || "In Progress"}
                          />
                        </td>
                        <td>
                          {st.latestActivityAt
                            ? formatDateTime(st.latestActivityAt, timezone)
                            : tr("Never", "Нет")}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={styles.expandBtn}
                            onClick={() => onToggleStudent(st.studentId)}
                          >
                            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            {tr("Details", "Детали")}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={colSpanCount} className={styles.detailCell}>
                            <div className={styles.detailList}>
                              {(st.lessonBreakdown || []).map((lb) => {
                                const quizId = quizByLessonId.get(lb.lessonId);
                                const totalParts = lb.totalVideoParts ?? 1;
                                const completedParts = lb.completedVideoParts ?? 0;
                                return (
                                  <div key={lb.lessonId} className={styles.detailRow}>
                                    <div>
                                      <strong>{lb.lessonTitle}</strong>
                                      <div className={styles.subText}>
                                        {lb.moduleTitle} · {lb.stageTitle}
                                      </div>
                                      <div className={styles.subText}>
                                        {tr("Videos:", "Видео:")} {completedParts}/{totalParts}
                                        {totalParts > 0 && lb.currentVideoPartNumber
                                          ? ` · ${tr("Current:", "Текущая:")} ${tr("Part", "Ч.")} ${lb.currentVideoPartNumber}/${totalParts}${lb.currentVideoPartTitle ? ` (${lb.currentVideoPartTitle})` : ""}`
                                          : ""}
                                      </div>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                      {!lb.hasAccess && <StatusBadge value="No Access" />}
                                      <StatusBadge
                                        value={
                                          lb.status === "COMPLETED"
                                            ? "Completed"
                                            : lb.status === "IN_PROGRESS"
                                              ? "In Progress"
                                              : "Not Started"
                                        }
                                      />
                                      {lb.hasQuiz && (
                                        <StatusBadge
                                          value={
                                            lb.passed
                                              ? "Passed"
                                              : lb.attemptsCount > 0
                                                ? "Failed"
                                                : "Not Started"
                                          }
                                        />
                                      )}
                                      {lb.attemptsCount > 0 && (
                                        <span className={styles.subText}>
                                          {tr("Highest:", "Лучш.:")} {lb.bestScorePercent ?? 0}% ({lb.attemptsCount}{" "}
                                          {tr("att.", "поп.")})
                                        </span>
                                      )}
                                      {(lb.lastActivityAt || lb.completedAt) && (
                                        <span className={styles.subText}>
                                          {formatDateTime(
                                            lb.lastActivityAt || lb.completedAt,
                                            timezone,
                                          )}
                                        </span>
                                      )}
                                      {quizId && lb.attemptsCount > 0 && (
                                        <button
                                          type="button"
                                          className={styles.expandBtn}
                                          disabled={busy}
                                          onClick={() =>
                                            onResetAttempts(st.studentId, quizId)
                                          }
                                        >
                                          <RotateCcw size={12} /> {tr("Reset", "Сбросить")}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
