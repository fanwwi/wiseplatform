"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  TrendingUp,
  Users,
  CheckCircle2,
  AlertCircle,
  Globe2,
  CalendarDays,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

export default function AdminReportsPage() {
  const { students, curators, assignments, settings, showToast } = useAdmin();
  const { tr } = useLanguage();

  const [cycleFilter, setCycleFilter] = useState("All Cycles");
  const [groupFilter, setGroupFilter] = useState("All Groups");

  const scopedStudents = useMemo(() => {
    return students.filter((s) => {
      const matchesCycle =
        cycleFilter === "All Cycles" || s.cycle === cycleFilter;
      const matchesGroup =
        groupFilter === "All Groups" || s.group === groupFilter;
      return matchesCycle && matchesGroup;
    });
  }, [students, cycleFilter, groupFilter]);

  const scopedStudentIds = useMemo(
    () => new Set(scopedStudents.map((s) => s.id)),
    [scopedStudents],
  );

  const scopedAssignments = useMemo(() => {
    return assignments.filter(
      (a) =>
        !a.archived &&
        (a.assignedStudentIds.length === 0 ||
          a.assignedStudentIds.some((id) => scopedStudentIds.has(id))),
    );
  }, [assignments, scopedStudentIds]);

  const avgProgress = useMemo(() => {
    if (scopedStudents.length === 0) return 0;
    return Math.round(
      scopedStudents.reduce((acc, s) => acc + s.progress, 0) /
        scopedStudents.length,
    );
  }, [scopedStudents]);

  const completedAssignments = scopedAssignments.filter(
    (a) => a.status === "Approved" || a.status === "Completed",
  ).length;
  const overdueAssignmentsList = scopedAssignments.filter(
    (a) => a.status === "Overdue",
  );
  const completionRate = scopedAssignments.length
    ? Math.round((completedAssignments / scopedAssignments.length) * 100)
    : 0;

  const progressBands = useMemo(() => {
    const total = scopedStudents.length || 1;
    return [
      {
        label: tr("75% – 100% (On Track)", "75% – 100% (По графику)"),
        color: "#199565",
        count: scopedStudents.filter((s) => s.progress >= 75).length,
      },
      {
        label: tr("50% – 74% (Steady)", "50% – 74% (Стабильно)"),
        color: "#1769ea",
        count: scopedStudents.filter((s) => s.progress >= 50 && s.progress < 75)
          .length,
      },
      {
        label: tr("0% – 49% (Needs Support)", "0% – 49% (Нужна поддержка)"),
        color: "#dc9227",
        count: scopedStudents.filter((s) => s.progress < 50).length,
      },
    ].map((b) => ({
      ...b,
      percent: Math.round((b.count / total) * 100),
    }));
  }, [scopedStudents, tr]);

  const countryBreakdown = useMemo(() => {
    const map = {};
    scopedStudents.forEach((s) => {
      map[s.targetCountry] = (map[s.targetCountry] || 0) + 1;
    });
    const total = scopedStudents.length || 1;
    return Object.entries(map)
      .map(([country, count]) => ({
        country,
        count,
        percent: Math.round((count / total) * 100),
      }))
      .sort((a, b) => b.count - a.count);
  }, [scopedStudents]);

  const cycleStats = useMemo(() => {
    return settings.cycles.map((cyc) => {
      const list = students.filter((s) => s.cycle === cyc.name);
      const avg = list.length
        ? Math.round(list.reduce((sum, s) => sum + s.progress, 0) / list.length)
        : 0;
      return {
        ...cyc,
        studentCount: list.length,
        avgProgress: avg,
      };
    });
  }, [settings.cycles, students]);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("ANALYTICS & INSIGHTS", "АНАЛИТИКА И ОТЧЁТЫ")}
          </div>
          <h1>{tr("Reports", "Отчёты")}</h1>
          <p>
            {tr(
              "Analyze student progress, assignment completion, overdue risk, curator workload, and cycle statistics.",
              "Анализируйте прогресс студентов, выполнение заданий, просрочки, нагрузку кураторов и статистику циклов.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <select
            aria-label={tr("Filter by admission cycle", "Фильтр по циклу поступления")}
            className={styles.selectInput}
            value={cycleFilter}
            onChange={(e) => setCycleFilter(e.target.value)}
          >
            <option value="All Cycles">{tr("All Cycles", "Все циклы")}</option>
            {settings.cycles.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label={tr("Filter by student group", "Фильтр по группе")}
            className={styles.selectInput}
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
          >
            <option value="All Groups">{tr("All Groups", "Все группы")}</option>
            {settings.groups.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() =>
              showToast(
                tr(
                  `Demo export: PDF summary prepared for ${cycleFilter}`,
                  `Демо-экспорт: PDF-отчёт подготовлен (${cycleFilter})`,
                ),
              )
            }
          >
            <Download size={15} />
            {tr("Export PDF", "Экспорт PDF")}
          </button>

          <button
            type="button"
            className={styles.primaryButton}
            onClick={() =>
              showToast(
                tr(
                  `Demo export: CSV dataset prepared for ${cycleFilter}`,
                  `Демо-экспорт: CSV-выгрузка подготовлена (${cycleFilter})`,
                ),
              )
            }
          >
            <Download size={15} />
            {tr("Export CSV", "Экспорт CSV")}
          </button>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Students in Scope", "Студентов в выборке")}</span>
            <strong>{scopedStudents.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <TrendingUp size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Student Progress (Avg)", "Средний прогресс")}</span>
            <strong>{avgProgress}%</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assignment Completion", "Выполнение заданий")}</span>
            <strong>{completionRate}%</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue Assignments", "Просроченные задания")}</span>
            <strong>{overdueAssignmentsList.length}</strong>
          </div>
        </div>
      </section>

      <div className={styles.twoColGrid} style={{ marginBottom: 20 }}>
        {/* Student Progress */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Student Progress", "Прогресс студентов")}</h2>
              <p>{tr("Distribution across readiness tiers", "Распределение по уровням готовности")}</p>
            </div>
            <BarChart3 size={18} color="#1769ea" />
          </div>

          <div className={styles.barChartRow}>
            {progressBands.map((band) => (
              <div className={styles.barChartItem} key={band.label}>
                <div className={styles.barChartHead}>
                  <span>{band.label}</span>
                  <strong>
                    {band.count} ({band.percent}%)
                  </strong>
                </div>
                <div className={styles.barChartTrack}>
                  <div
                    className={styles.barChartFill}
                    style={{
                      width: `${band.percent}%`,
                      background: band.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Students by Country */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Students by Country", "Студенты по странам")}</h2>
              <p>{tr("Target admissions countries in selected scope", "Целевые страны поступления в выбранной выборке")}</p>
            </div>
            <Globe2 size={18} color="#1769ea" />
          </div>

          {countryBreakdown.length === 0 ? (
            <p style={{ fontSize: 13, color: "#7d8ba0" }}>
              {tr("No students match the selected filters.", "Нет студентов по выбранным фильтрам.")}
            </p>
          ) : (
            <div className={styles.barChartRow}>
              {countryBreakdown.map((row) => (
                <div className={styles.barChartItem} key={row.country}>
                  <div className={styles.barChartHead}>
                    <span>{row.country}</span>
                    <strong>
                      {row.count} {tr("students", "студ.")} ({row.percent}%)
                    </strong>
                  </div>
                  <div className={styles.barChartTrack}>
                    <div
                      className={styles.barChartFill}
                      style={{ width: `${row.percent}%`, background: "#1769ea" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className={styles.twoColGrid} style={{ marginBottom: 20 }}>
        {/* Curator Workload */}
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>{tr("Curator Workload", "Нагрузка кураторов")}</h2>
              <p>{tr("Assigned capacity utilization per mentor", "Загрузка по лимиту студентов на каждого куратора")}</p>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Curator", "Куратор")}</th>
                  <th>{tr("Assigned", "Назначено")}</th>
                  <th>{tr("Capacity", "Лимит")}</th>
                  <th>{tr("Utilization", "Загрузка")}</th>
                </tr>
              </thead>
              <tbody>
                {curators.map((cur) => {
                  const count = students.filter(
                    (s) => s.curatorId === cur.id && s.status === "Active",
                  ).length;
                  const pct = Math.min(
                    100,
                    Math.round((count / (cur.capacity || 1)) * 100),
                  );
                  return (
                    <tr key={cur.id}>
                      <td>
                        <strong>{cur.name}</strong>
                      </td>
                      <td>{count}</td>
                      <td>{cur.capacity}</td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Admission Cycle Statistics */}
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>{tr("Admission Cycle Statistics", "Статистика по циклам поступления")}</h2>
              <p>{tr("Cohort enrollment and average progress by cycle", "Количество студентов и средний прогресс по циклам")}</p>
            </div>
            <CalendarDays size={18} color="#1769ea" />
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Cycle", "Цикл")}</th>
                  <th>{tr("Students", "Студенты")}</th>
                  <th>{tr("Avg Progress", "Сред. прогресс")}</th>
                  <th>{tr("Status", "Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {cycleStats.map((cyc) => (
                  <tr key={cyc.id}>
                    <td>
                      <strong>{cyc.name}</strong>
                    </td>
                    <td>{cyc.studentCount}</td>
                    <td>{cyc.avgProgress}%</td>
                    <td>
                      <StatusBadge value={cyc.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Overdue Assignments Breakdown */}
      <section className={styles.panelFlush}>
        <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
          <div>
            <h2>{tr("Overdue Assignments Breakdown", "Разбивка просроченных заданий")}</h2>
            <p>{tr("Tasks requiring immediate escalation", "Задания, требующие срочного внимания")}</p>
          </div>
        </div>

        {overdueAssignmentsList.length === 0 ? (
          <div className={styles.emptyState}>
            <CheckCircle2 size={28} color="#199565" />
            <h3>{tr("Zero overdue assignments", "Просроченных заданий нет")}</h3>
            <p>{tr("All tracked assignments in this filter scope are on schedule.", "Все задания в выбранном фильтре выполняются по графику.")}</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Assignment", "Задание")}</th>
                  <th>{tr("Category", "Категория")}</th>
                  <th>{tr("Students", "Студенты")}</th>
                  <th>{tr("Deadline", "Дедлайн")}</th>
                  <th>{tr("Priority", "Приоритет")}</th>
                </tr>
              </thead>
              <tbody>
                {overdueAssignmentsList.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.title}</strong>
                    </td>
                    <td>{a.category}</td>
                    <td>
                      {a.assignedStudentIds
                        .map((id) => students.find((s) => s.id === id)?.name)
                        .filter(Boolean)
                        .join(", ")}
                    </td>
                    <td>{a.deadline}</td>
                    <td>
                      <StatusBadge value={a.priority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
