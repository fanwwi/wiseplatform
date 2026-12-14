"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, RefreshCw, TrendingUp } from "lucide-react";
import styles from "../../app/admin/Admin.module.css";
import { StatusBadge } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import { statisticsApi } from "../../lib/services/statisticsApi";
import { universitiesApi } from "../../lib/services/universitiesApi";
import { formatDateTime } from "../../lib/formatters";
import { useAuth } from "../../app/providers/AuthProvider";

function MetricBar({ label, value, max, color = "var(--wise-info-dot)" }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <div
        style={{
          height: 8,
          borderRadius: 999,
          background: "var(--wise-surface-alt)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: color,
            borderRadius: 999,
            transition: "width 0.3s ease",
          }}
        />
      </div>
    </div>
  );
}

export default function StatisticsWorkspace({ role = "STUDENT" }) {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";
  const isAdmin = role === "ADMIN";
  const isCurator = role === "CURATOR";
  const isStudent = role === "STUDENT";

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [cycleId, setCycleId] = useState("");
  const [cycles, setCycles] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const fetchAll = useCallback(async () => {
    try {
      const params = {};
      if (fromDate) params.from = new Date(`${fromDate}T00:00:00Z`).toISOString();
      if (toDate) params.to = new Date(`${toDate}T23:59:59Z`).toISOString();
      if (isAdmin && cycleId) params.admissionCycleId = cycleId;

      const [statsData, cyclesRes] = await Promise.all([
        statisticsApi.get(params),
        isAdmin && cycles.length === 0
          ? universitiesApi.listCycles({ includeArchived: true }).catch(() => [])
          : Promise.resolve(null),
      ]);
      setError("");
      setStats(statsData);
      if (Array.isArray(cyclesRes)) {
        setCycles(cyclesRes);
      } else if (cyclesRes?.items) {
        setCycles(cyclesRes.items);
      }
    } catch (err) {
      setError(
        err?.message || tr("Failed to load statistics.", "Не удалось загрузить статистику."),
      );
    } finally {
      setLoading(false);
    }
  }, [cycleId, cycles.length, fromDate, isAdmin, toDate, tr]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (active) await fetchAll();
    }
    init();
    return () => {
      active = false;
    };
  }, [fetchAll]);

  const handleRefresh = async () => {
    setLoading(true);
    await fetchAll();
  };

  const handleDownloadPdf = async () => {
    setExporting(true);
    setError("");
    try {
      const params = {};
      if (fromDate) params.from = new Date(`${fromDate}T00:00:00Z`).toISOString();
      if (toDate) params.to = new Date(`${toDate}T23:59:59Z`).toISOString();
      if (isAdmin && cycleId) params.admissionCycleId = cycleId;
      await statisticsApi.downloadPdf(params);
    } catch (err) {
      setError(
        err?.message || tr("Failed to export PDF report.", "Ошибка экспорта PDF-отчёта."),
      );
    } finally {
      setExporting(false);
    }
  };

  const s = stats?.student;
  const c = stats?.curator;
  const a = stats?.admin;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div
        className={styles.card}
        style={{
          padding: 18,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
            <BarChart3 size={20} color="var(--wise-info-dot)" />
            {tr("Statistics & Progress Analytics", "Статистика и прогресс")}
          </h2>
          <p className={styles.mutedText} style={{ margin: "4px 0 0", fontSize: 13 }}>
            {tr(
              "Live metrics computed directly from database records. Export a professional WISE PDF summary anytime.",
              "Живая статистика на основе данных базы. Вы можете экспортировать PDF-отчёт WISE в любой момент.",
            )}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <input
            type="date"
            aria-label="From date"
            className={styles.input}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={{ width: 150 }}
          />
          <input
            type="date"
            aria-label="To date"
            className={styles.input}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            style={{ width: 150 }}
          />
          {isAdmin && cycles.length > 0 && (
            <select
              className={styles.select}
              value={cycleId}
              onChange={(e) => setCycleId(e.target.value)}
            >
              <option value="">{tr("All Admission Cycles", "Все циклы приёма")}</option>
              {cycles.map((cyc) => (
                <option key={cyc.id} value={cyc.id}>
                  {cyc.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={handleRefresh}
            disabled={loading}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={handleDownloadPdf}
            disabled={exporting || loading}
          >
            <Download size={14} />{" "}
            {exporting
              ? tr("Generating PDF...", "Создаём PDF...")
              : tr("Export PDF", "Экспорт PDF")}
          </button>
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      {loading && !stats ? (
        <div className={styles.card} style={{ padding: 28, textAlign: "center" }}>
          {tr("Calculating statistics...", "Расчёт статистики...")}
        </div>
      ) : null}

      {/* STUDENT DASHBOARD */}
      {isStudent && s && (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Total Assigned Tasks", "Всего заданий")}</span>
              <strong className={styles.statValue}>{s.assignments.totalAssigned}</strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Approved Tasks", "Принято заданий")}</span>
              <strong className={styles.statValue}>
                {s.assignments.approved} ({s.assignments.completionRatePercent}%)
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Pending / In Review", "Ожидает / На проверке")}</span>
              <strong className={styles.statValue}>
                {s.assignments.pending} / {s.assignments.awaitingReview}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Revision / Overdue", "Доработка / Просрочено")}</span>
              <strong className={styles.statValue}>
                {s.assignments.requiresRevision} / {s.assignments.overdue}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Goals Avg Progress", "Прогресс целей")}</span>
              <strong className={styles.statValue}>
                {s.goalsAndMilestones.averageGoalProgressPercent}%
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Meetings (Done / Upcoming)", "Встречи")}</span>
              <strong className={styles.statValue}>
                {s.meetings.completed} / {s.meetings.upcoming}
              </strong>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 16,
            }}
          >
            <div className={styles.card} style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, display: "flex", alignItems: "center", gap: 6 }}>
                <TrendingUp size={16} /> {tr("Task Breakdown", "Распределение заданий")}
              </h3>
              <MetricBar
                label={tr("Approved", "Принято")}
                value={s.assignments.approved}
                max={s.assignments.totalAssigned}
                color="var(--wise-success-dot)"
              />
              <MetricBar
                label={tr("Awaiting Review", "На проверке")}
                value={s.assignments.awaitingReview}
                max={s.assignments.totalAssigned}
                color="var(--wise-warning-dot)"
              />
              <MetricBar
                label={tr("Pending / In Progress", "В работе")}
                value={s.assignments.pending}
                max={s.assignments.totalAssigned}
                color="var(--wise-info-dot)"
              />
              <MetricBar
                label={tr("Requires Revision", "Требует доработки")}
                value={s.assignments.requiresRevision}
                max={s.assignments.totalAssigned}
                color="var(--wise-danger-dot)"
              />
              <MetricBar
                label={tr("Overdue", "Просрочено")}
                value={s.assignments.overdue}
                max={s.assignments.totalAssigned}
                color="var(--wise-danger-dot)"
              />
            </div>

            <div className={styles.card} style={{ padding: 18 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
                {tr("Milestones, Applications & LMS", "Этапы, заявки и уроки")}
              </h3>
              <table className={styles.table}>
                <tbody>
                  <tr>
                    <td>{tr("Milestones Completed", "Завершённые этапы")}</td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>
                      {s.goalsAndMilestones.completedMilestones} / {s.goalsAndMilestones.totalMilestones}
                    </td>
                  </tr>
                  <tr>
                    <td>{tr("Deadlines (Done / Overdue)", "Дедлайны (Вып. / Проср.)")}</td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>
                      {s.deadlines.completed} / {s.deadlines.overdue}
                    </td>
                  </tr>
                  <tr>
                    <td>{tr("Applications (Total / Accepted)", "Заявки (Всего / Одобрено)")}</td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>
                      {s.applications.total} / {s.applications.accepted}
                    </td>
                  </tr>
                  <tr>
                    <td>{tr("Video Lessons Completed", "Пройдено видеоуроков")}</td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>
                      {s.learning.completedLessons} / {s.learning.totalLessons}
                    </td>
                  </tr>
                  <tr>
                    <td>{tr("Quizzes Passed", "Квизов сдано")}</td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>
                      {s.learning.passedQuizzes}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* CURATOR DASHBOARD */}
      {isCurator && c && (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Assigned Students", "Студентов")}</span>
              <strong className={styles.statValue}>{c.students.totalAssigned}</strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Online Now", "Онлайн сейчас")}</span>
              <strong className={styles.statValue}>{c.students.onlineStudents}</strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Active / Inactive (3d+)", "Активные / Неактивные")}</span>
              <strong className={styles.statValue}>
                {c.students.activeStudents} / {c.students.inactiveStudents}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Requires Check / Awaiting", "На проверке")}</span>
              <strong className={styles.statValue}>
                {c.assignments.requiresCheck} / {c.assignments.awaitingReview}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Approved / Overdue", "Принято / Просрочено")}</span>
              <strong className={styles.statValue}>
                {c.assignments.approved} / {c.assignments.overdue}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Meetings (Upcoming / Done)", "Встречи")}</span>
              <strong className={styles.statValue}>
                {c.meetings.upcoming} / {c.meetings.completed}
              </strong>
            </div>
          </div>

          <div className={styles.card} style={{ padding: 16, overflowX: "auto" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
              {tr("Assigned Student Progress Summaries", "Сводка прогресса студентов")}
            </h3>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Role", "Роль")}</th>
                  <th>{tr("Tasks Approved", "Задания")}</th>
                  <th>{tr("Awaiting Review", "На проверке")}</th>
                  <th>{tr("Overdue", "Просрочено")}</th>
                  <th>{tr("Goal Avg", "Прогресс целей")}</th>
                  <th>{tr("Presence", "Статус")}</th>
                  <th>{tr("Last Curator Work", "Посл. работа")}</th>
                </tr>
              </thead>
              <tbody>
                {c.studentProgressSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 20 }}>
                      {tr("No assigned students.", "Нет назначенных студентов.")}
                    </td>
                  </tr>
                ) : (
                  c.studentProgressSummaries.map((st) => (
                    <tr key={st.studentId}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{st.fullName}</div>
                        <div className={styles.mutedText} style={{ fontSize: 12 }}>
                          {st.email}
                        </div>
                      </td>
                      <td>{st.assignmentRole}</td>
                      <td>
                        {st.tasksApproved} / {st.tasksTotal}
                      </td>
                      <td>{st.tasksAwaitingReview}</td>
                      <td>{st.overdueTasks}</td>
                      <td>{st.goalProgressPercent}%</td>
                      <td>
                        <StatusBadge
                          status={st.onlineStatus}
                          label={st.onlineStatus}
                        />
                      </td>
                      <td>
                        {st.lastCuratorActivityAt
                          ? formatDateTime(st.lastCuratorActivityAt, timezone)
                          : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ADMIN DASHBOARD */}
      {isAdmin && a && (
        <>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Students (Active / Total)", "Студенты")}</span>
              <strong className={styles.statValue}>
                {a.accounts.activeStudents} / {a.accounts.totalStudents}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Curators (Active / Pending)", "Кураторы")}</span>
              <strong className={styles.statValue}>
                {a.accounts.activeCurators} / {a.accounts.pendingCurators}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Tasks Approved Rate", "Успешность заданий")}</span>
              <strong className={styles.statValue}>
                {a.assignmentsAndSubmissions.approvalRatePercent}% ({a.assignmentsAndSubmissions.approved}/
                {a.assignmentsAndSubmissions.totalAssignments})
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Requires Check / Overdue", "Проверка / Просрочено")}</span>
              <strong className={styles.statValue}>
                {a.assignmentsAndSubmissions.requiresCheck} / {a.assignmentsAndSubmissions.overdue}
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Goals / Milestones Avg", "Цели и этапы")}</span>
              <strong className={styles.statValue}>
                {a.goalsAndMilestones.averageGoalProgressPercent}% ({a.goalsAndMilestones.completedMilestones}/
                {a.goalsAndMilestones.totalMilestones})
              </strong>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{tr("Meetings (Sched / Done)", "Встречи")}</span>
              <strong className={styles.statValue}>
                {a.meetings.scheduled} / {a.meetings.completed}
              </strong>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: 16,
            }}
          >
            <div className={styles.card} style={{ padding: 16, overflowX: "auto" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
                {tr("Student Distribution by Curator", "Распределение студентов по кураторам")}
              </h3>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Curator", "Куратор")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th>{tr("Primary Students", "Студентов")}</th>
                  </tr>
                </thead>
                <tbody>
                  {a.curatorDistribution.map((cur) => (
                    <tr key={cur.curatorId}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{cur.fullName}</div>
                        <div className={styles.mutedText} style={{ fontSize: 12 }}>
                          {cur.email}
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={cur.status} label={cur.status} />
                      </td>
                      <td style={{ fontWeight: 700 }}>{cur.primaryStudentsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.card} style={{ padding: 16, overflowX: "auto" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
                {tr("Admission Cycles Overview", "Циклы поступления")}
              </h3>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Cycle", "Цикл")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th>{tr("Students", "Студенты")}</th>
                    <th>{tr("Applications", "Заявки")}</th>
                  </tr>
                </thead>
                <tbody>
                  {a.admissionCycles.map((cyc) => (
                    <tr key={cyc.cycleId}>
                      <td style={{ fontWeight: 600 }}>{cyc.name}</td>
                      <td>
                        <StatusBadge
                          status={cyc.isActive ? "ACTIVE" : "ARCHIVED"}
                          label={cyc.status}
                        />
                      </td>
                      <td>{cyc.studentCount}</td>
                      <td>{cyc.applicationCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
