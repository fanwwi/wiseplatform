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

export default function AdminReportsPage() {
  const { students, curators, assignments, settings, showToast } = useAdmin();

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
        label: "75% – 100% (On Track)",
        color: "#199565",
        count: scopedStudents.filter((s) => s.progress >= 75).length,
      },
      {
        label: "50% – 74% (Steady)",
        color: "#1769ea",
        count: scopedStudents.filter((s) => s.progress >= 50 && s.progress < 75)
          .length,
      },
      {
        label: "0% – 49% (Needs Support)",
        color: "#dc9227",
        count: scopedStudents.filter((s) => s.progress < 50).length,
      },
    ].map((b) => ({
      ...b,
      percent: Math.round((b.count / total) * 100),
    }));
  }, [scopedStudents]);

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
            ANALYTICS &amp; INSIGHTS
          </div>
          <h1>Reports</h1>
          <p>
            Analyze student progress, assignment completion, overdue risk,
            curator workload, and cycle statistics.
          </p>
        </div>

        <div className={styles.headerActions}>
          <select
            aria-label="Filter by admission cycle"
            className={styles.selectInput}
            value={cycleFilter}
            onChange={(e) => setCycleFilter(e.target.value)}
          >
            <option value="All Cycles">All Cycles</option>
            {settings.cycles.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by student group"
            className={styles.selectInput}
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
          >
            <option value="All Groups">All Groups</option>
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
              showToast(`Demo export: PDF summary prepared for ${cycleFilter}`)
            }
          >
            <Download size={15} />
            Export PDF
          </button>

          <button
            type="button"
            className={styles.primaryButton}
            onClick={() =>
              showToast(`Demo export: CSV dataset prepared for ${cycleFilter}`)
            }
          >
            <Download size={15} />
            Export CSV
          </button>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Students in Scope</span>
            <strong>{scopedStudents.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <TrendingUp size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Student Progress (Avg)</span>
            <strong>{avgProgress}%</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Assignment Completion</span>
            <strong>{completionRate}%</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Overdue Assignments</span>
            <strong>{overdueAssignmentsList.length}</strong>
          </div>
        </div>
      </section>

      <div className={styles.twoColGrid} style={{ marginBottom: 20 }}>
        {/* Student Progress */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Student Progress</h2>
              <p>Distribution across readiness tiers</p>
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
              <h2>Students by Country</h2>
              <p>Target admissions countries in selected scope</p>
            </div>
            <Globe2 size={18} color="#1769ea" />
          </div>

          {countryBreakdown.length === 0 ? (
            <p style={{ fontSize: 13, color: "#7d8ba0" }}>
              No students match the selected filters.
            </p>
          ) : (
            <div className={styles.barChartRow}>
              {countryBreakdown.map((row) => (
                <div className={styles.barChartItem} key={row.country}>
                  <div className={styles.barChartHead}>
                    <span>{row.country}</span>
                    <strong>
                      {row.count} students ({row.percent}%)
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
              <h2>Curator Workload</h2>
              <p>Assigned capacity utilization per mentor</p>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Curator</th>
                  <th>Assigned</th>
                  <th>Capacity</th>
                  <th>Utilization</th>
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
              <h2>Admission Cycle Statistics</h2>
              <p>Cohort enrollment and average progress by cycle</p>
            </div>
            <CalendarDays size={18} color="#1769ea" />
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Cycle</th>
                  <th>Students</th>
                  <th>Avg Progress</th>
                  <th>Status</th>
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
            <h2>Overdue Assignments Breakdown</h2>
            <p>Tasks requiring immediate escalation</p>
          </div>
        </div>

        {overdueAssignmentsList.length === 0 ? (
          <div className={styles.emptyState}>
            <CheckCircle2 size={28} color="#199565" />
            <h3>Zero overdue assignments</h3>
            <p>All tracked assignments in this filter scope are on schedule.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Assignment</th>
                  <th>Category</th>
                  <th>Students</th>
                  <th>Deadline</th>
                  <th>Priority</th>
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
