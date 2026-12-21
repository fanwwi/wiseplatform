"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  RefreshCw,
  Target,
  Users,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useLanguage } from "../../../i18n/LanguageContext";
import { reportsApi } from "../../../lib/services/reportsApi";
import { settingsApi } from "../../../lib/services/settingsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import WiseSelect from "../../../components/common/WiseSelect";

export default function AdminReportsPage() {
  const { tr, translateStatus } = useLanguage();

  const [analytics, setAnalytics] = useState(null);
  const [cycles, setCycles] = useState([]);
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);

  const [filters, setFilters] = useState({
    from: "",
    to: "",
    admissionCycleId: "",
    country: "",
    curatorId: "",
    mentorId: "",
    studentStatus: "",
  });

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      settingsApi.getReference().catch(() => null),
      curatorsApi.list({ limit: 100 }).catch(() => ({ data: [] })),
      mentorsApi.list({ limit: 100 }).catch(() => ({ data: [] })),
    ]).then(([ref, curRes, menRes]) => {
      if (!active) return;
      setCycles(ref?.cycles || []);
      setCurators(curRes?.data || []);
      setMentors(menRes?.data || []);
    });
    return () => {
      active = false;
    };
  }, []);

  const [reloadTick, setReloadTick] = useState(0);
  const loadAnalytics = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    reportsApi
      .getAnalytics(filters)
      .then((data) => {
        if (!active) return;
        setAnalytics(data);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load platform analytics.", "Не удалось загрузить аналитику."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, reloadTick, tr]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const csvText = await reportsApi.exportCsv(filters);
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wise-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Export failed.", "Ошибка экспорта."));
    } finally {
      setExporting(false);
    }
  };

  const resetFilters = () => {
    setFilters({
      from: "",
      to: "",
      admissionCycleId: "",
      country: "",
      curatorId: "",
      mentorId: "",
      studentStatus: "",
    });
  };

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("LIVE PLATFORM ANALYTICS", "ЖИВАЯ АНАЛИТИКА ПЛАТФОРМЫ")}
          </div>
          <h1>{tr("Reports & Analytics", "Отчёты и аналитика")}</h1>
          <p>
            {tr(
              "Real-time PostgreSQL aggregations across students, curators, mentors, assignment timeliness, deadlines, and goal completion.",
              "Аналитика в реальном времени из PostgreSQL по студентам, кураторам, менторам, срокам сдачи заданий, дедлайнам и целям.",
            )}
          </p>
        </div>

        <div className={`${styles.headerActions} ${styles.noPrint}`}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={loadAnalytics}
            disabled={loading}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => window.print()}
            disabled={loading || !analytics}
          >
            <FileText size={14} />
            {tr("Download PDF", "Скачать PDF")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={handleExportCsv}
            disabled={exporting}
          >
            <Download size={14} />
            {exporting ? tr("Exporting...", "Экспорт...") : tr("Export CSV", "Экспорт CSV")}
          </button>
        </div>
      </section>

      {/* Filters bar */}
      <section className={`${styles.panel} ${styles.noPrint}`} style={{ marginBottom: 18 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("From Date", "Дата с")}</label>
            <input
              type="date"
              value={filters.from}
              onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            />
          </div>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("To Date", "Дата по")}</label>
            <input
              type="date"
              value={filters.to}
              onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            />
          </div>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Admission Cycle", "Цикл")}</label>
            <WiseSelect
              value={filters.admissionCycleId}
              onChange={(val) =>
                setFilters((f) => ({ ...f, admissionCycleId: val }))
              }
              options={[
                { value: "", label: tr("All Cycles", "Все циклы") },
                ...cycles.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Curator", "Куратор")}</label>
            <WiseSelect
              value={filters.curatorId}
              onChange={(val) => setFilters((f) => ({ ...f, curatorId: val }))}
              options={[
                { value: "", label: tr("All Curators", "Все кураторы") },
                ...curators.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Mentor", "Ментор")}</label>
            <WiseSelect
              value={filters.mentorId}
              onChange={(val) => setFilters((f) => ({ ...f, mentorId: val }))}
              options={[
                { value: "", label: tr("All Mentors", "Все менторы") },
                ...mentors.map((m) => ({ value: m.id, label: m.name })),
              ]}
            />
          </div>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Target Country", "Страна")}</label>
            <input
              type="text"
              placeholder={tr("e.g., USA", "Напр., USA")}
              value={filters.country}
              onChange={(e) => setFilters((f) => ({ ...f, country: e.target.value }))}
            />
          </div>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Student Status", "Статус")}</label>
            <WiseSelect
              value={filters.studentStatus}
              onChange={(val) =>
                setFilters((f) => ({ ...f, studentStatus: val }))
              }
              options={[
                { value: "", label: tr("All", "Все") },
                { value: "ACTIVE", label: tr("Active", "Активные") },
                { value: "ARCHIVED", label: tr("Archived", "Архив") },
              ]}
            />
          </div>
          <button type="button" className={styles.secondaryButton} onClick={resetFilters}>
            {tr("Reset", "Сбросить")}
          </button>
        </div>
      </section>

      {error && (
        <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading || !analytics ? (
        <section className={styles.panel}>
          <div className={styles.emptyState}>
            <BarChart3 size={30} />
            <h3>{tr("Calculating live PostgreSQL metrics...", "Загружаем метрики из PostgreSQL...")}</h3>
          </div>
        </section>
      ) : (
        <>
          <section className={styles.statsGrid4}>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.primary}`}>
                <Users size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>{tr("Active Students", "Активные студенты")}</span>
                <strong>{analytics.students.active}</strong>
                <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
                  {analytics.students.total} {tr("total", "всего")} · {analytics.students.unassigned}{" "}
                  {tr("unassigned", "без куратора")}
                </small>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.success}`}>
                <CheckCircle2 size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>{tr("On-Time Submissions", "Сдача в срок")}</span>
                <strong>{analytics.submissions.onTimeRatePercent}%</strong>
                <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
                  {analytics.submissions.onTime} / {analytics.submissions.total} ·{" "}
                  {tr("avg", "сред.")} {analytics.submissions.averageAttemptsBeforeApproval}{" "}
                  {tr("attempts", "попыток")}
                </small>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.danger}`}>
                <AlertTriangle size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>{tr("Overdue Tasks / Deadlines", "Просрочки")}</span>
                <strong>
                  {analytics.assignments.overdue} / {analytics.deadlines.overdue}
                </strong>
                <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
                  {analytics.assignments.awaitingReview} {tr("awaiting review", "на проверке")} ·{" "}
                  {analytics.issues.open} {tr("open issues", "откр. проблем")}
                </small>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.purple}`}>
                <Target size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>{tr("Goal Completion", "Выполнение целей")}</span>
                <strong>{analytics.goals.completionRatePercent}%</strong>
                <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
                  {analytics.goals.completed} / {analytics.goals.total} ·{" "}
                  {tr("avg progress", "ср. прогресс")} {analytics.students.averageProgressPercent}%
                </small>
              </div>
            </div>
          </section>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18, marginTop: 18 }}>
            {/* Assignment status breakdown */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>{tr("Assignments by Status", "Задания по статусам")}</h2>
                  <p>{tr("Total assignments matching filters", "Всего заданий")}: {analytics.assignments.total}</p>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {Object.entries(analytics.assignments.byStatus || {}).map(([status, count]) => {
                  const pct =
                    analytics.assignments.total > 0
                      ? Math.round((count / analytics.assignments.total) * 100)
                      : 0;
                  return (
                    <div key={status}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                        <span>{translateStatus(status)}</span>
                        <strong>{count} ({pct}%)</strong>
                      </div>
                      <div style={{ height: 8, background: "var(--wise-neutral-bg)", borderRadius: 999, overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", background: "var(--wise-accent)" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Target Countries & Deadlines Health */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>{tr("Students by Target Country & Deadlines", "Студенты по странам и дедлайны")}</h2>
                  <p>
                    <Clock3 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {analytics.deadlines.upcomingNext7Days} {tr("due within 7 days", "на ближайшие 7 дней")} ·{" "}
                    {analytics.deadlines.rescheduled} {tr("rescheduled", "перенесено")}
                  </p>
                </div>
              </div>
              {(analytics.students.byCountry || []).length === 0 ? (
                <p style={{ color: "var(--wise-muted)", fontSize: 13 }}>
                  {tr("No student country data for selected filters.", "Нет данных по странам.")}
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {analytics.students.byCountry.map((row) => {
                    const pct =
                      analytics.students.active > 0
                        ? Math.round((row.count / analytics.students.active) * 100)
                        : 0;
                    return (
                      <div key={row.country}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                          <span>{row.country}</span>
                          <strong>{row.count} ({pct}%)</strong>
                        </div>
                        <div style={{ height: 8, background: "var(--wise-neutral-bg)", borderRadius: 999, overflow: "hidden" }}>
                          <div style={{ width: `${pct}%`, height: "100%", background: "var(--wise-accent-hover)" }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Curator Workload Table */}
          <section className={styles.panelFlush} style={{ marginTop: 18 }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--wise-border)" }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                {tr("Curator Workload & Review Performance", "Загрузка и эффективность кураторов")}
              </h2>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Curator", "Куратор")}</th>
                    <th>{tr("Students / Capacity", "Студентов / Лимит")}</th>
                    <th>{tr("Utilization", "Загрузка")}</th>
                    <th>{tr("Awaiting Review", "На проверке")}</th>
                    <th>{tr("Overdue", "Просрочено")}</th>
                    <th>{tr("Not Accepted", "Не принято")}</th>
                    <th>{tr("Accepted / Total", "Принято / Всего")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(analytics.curators || []).map((c) => (
                    <tr key={c.curatorId}>
                      <td>
                        <div style={{ fontWeight: 650 }}>{c.name}</div>
                        <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{c.email}</div>
                      </td>
                      <td>
                        <strong>{c.primaryStudents}</strong> / {c.maxStudents}
                      </td>
                      <td>
                        <strong>{c.utilizationPercent}%</strong>
                      </td>
                      <td>{c.awaitingReview}</td>
                      <td style={{ color: c.overdueAssignments > 0 ? "var(--wise-danger-text)" : "inherit", fontWeight: 600 }}>
                        {c.overdueAssignments}
                      </td>
                      <td style={{ color: (c.notAcceptedAssignments ?? 0) > 0 ? "var(--wise-danger-text)" : "inherit", fontWeight: 600 }}>
                        {c.notAcceptedAssignments ?? 0}
                      </td>
                      <td>
                        {c.approvedAssignments} / {c.totalAssignments}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mentor Workload Table (Independent from Curators) */}
          <section className={styles.panelFlush} style={{ marginTop: 18 }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--wise-border)" }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                {tr("Mentor Workload & Review Performance", "Загрузка и эффективность менторов")}
              </h2>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Mentor", "Ментор")}</th>
                    <th>{tr("Students / Capacity", "Студентов / Лимит")}</th>
                    <th>{tr("Utilization", "Загрузка")}</th>
                    <th>{tr("Awaiting Review", "На проверке")}</th>
                    <th>{tr("Overdue", "Просрочено")}</th>
                    <th>{tr("Not Accepted", "Не принято")}</th>
                    <th>{tr("Accepted / Total", "Принято / Всего")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(analytics.mentors || []).map((m) => (
                    <tr key={m.mentorId}>
                      <td>
                        <div style={{ fontWeight: 650 }}>{m.name}</div>
                        <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{m.email}</div>
                      </td>
                      <td>
                        <strong>{m.assignedStudents}</strong> / {m.maxStudents}
                      </td>
                      <td>
                        <strong>{m.utilizationPercent}%</strong>
                      </td>
                      <td>{m.awaitingReview}</td>
                      <td style={{ color: m.overdueAssignments > 0 ? "var(--wise-danger-text)" : "inherit", fontWeight: 600 }}>
                        {m.overdueAssignments}
                      </td>
                      <td style={{ color: (m.notAcceptedAssignments ?? 0) > 0 ? "var(--wise-danger-text)" : "inherit", fontWeight: 600 }}>
                        {m.notAcceptedAssignments ?? 0}
                      </td>
                      <td>
                        {m.approvedAssignments} / {m.totalAssignments}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
