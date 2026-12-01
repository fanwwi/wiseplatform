"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  TrendingUp,
  Users,
  CheckCircle2,
  Globe2,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

const monthlySubmissions = [
  { month: "Jul", value: 14 },
  { month: "Aug", value: 21 },
  { month: "Sep", value: 32 },
  { month: "Oct", value: 39 },
  { month: "Nov", value: 48 },
  { month: "Dec", value: 36 },
];

export default function AdminReportsPage() {
  const { students, curators, assignments, metrics, showToast } = useAdmin();
  const [cycleFilter, setCycleFilter] = useState("All Cycles");

  const scopedStudents = useMemo(() => {
    if (cycleFilter === "All Cycles") return students;
    return students.filter((s) => s.cycle === cycleFilter);
  }, [students, cycleFilter]);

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

  const progressBands = useMemo(() => {
    const total = scopedStudents.length || 1;
    const bands = [
      {
        label: "75% – 100% (On Track / Ready)",
        color: "#199565",
        count: scopedStudents.filter((s) => s.progress >= 75).length,
      },
      {
        label: "50% – 74% (Steady Progress)",
        color: "#1769ea",
        count: scopedStudents.filter((s) => s.progress >= 50 && s.progress < 75)
          .length,
      },
      {
        label: "0% – 49% (Needs Support)",
        color: "#dc9227",
        count: scopedStudents.filter((s) => s.progress < 50).length,
      },
    ];
    return bands.map((b) => ({
      ...b,
      percent: Math.round((b.count / total) * 100),
    }));
  }, [scopedStudents]);

  const approvalRate = useMemo(() => {
    if (assignments.length === 0) return 0;
    const approved = assignments.filter((a) => a.status === "Approved").length;
    return Math.round((approved / assignments.length) * 100);
  }, [assignments]);

  function handleExportCsv() {
    const header = "Name,Email,Target Country,Major,Cycle,Progress,Status\n";
    const rows = scopedStudents
      .map(
        (s) =>
          `"${s.name}","${s.email}","${s.targetCountry}","${s.major}","${s.cycle}",${s.progress}%,"${s.status}"`,
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wise-admin-report-${cycleFilter
      .toLowerCase()
      .replace(/\s+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("CSV report downloaded");
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            ANALYTICS &amp; EXPORTS
          </div>
          <h1>Reports</h1>
          <p>
            Evaluate cohort progress, curator performance, submission trends,
            and target destinations.
          </p>
        </div>

        <div className={styles.headerActions}>
          <select
            aria-label="Select admissions cycle"
            className={styles.selectInput}
            value={cycleFilter}
            onChange={(e) => setCycleFilter(e.target.value)}
          >
            <option value="All Cycles">All Cycles</option>
            <option value="Fall 2027">Fall 2027</option>
            <option value="Spring 2027">Spring 2027</option>
            <option value="Fall 2026">Fall 2026</option>
          </select>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={handleExportCsv}
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </section>

      <section className={styles.statsGrid3}>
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
            <span>Avg Cohort Progress</span>
            <strong>{metrics.avgProgress}%</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Assignment Approval Rate</span>
            <strong>{approvalRate}%</strong>
          </div>
        </div>
      </section>

      <div className={styles.twoColGrid} style={{ marginBottom: 20 }}>
        {/* Monthly Submissions Trend */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Monthly Assignment Submissions</h2>
              <p>Submission volume across the last 6 months</p>
            </div>
            <BarChart3 size={18} color="#1769ea" />
          </div>

          <div className={styles.verticalBars}>
            {monthlySubmissions.map((m) => (
              <div className={styles.verticalBarCol} key={m.month}>
                <span className={styles.verticalBarValue}>{m.value}</span>
                <div className={styles.verticalBarTrack}>
                  <div
                    className={styles.verticalBarFill}
                    style={{ height: `${Math.round((m.value / 55) * 100)}%` }}
                  />
                </div>
                <span className={styles.verticalBarLabel}>{m.month}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Student Progress Bands */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Progress Distribution</h2>
              <p>Breakdown of students by milestone completion band</p>
            </div>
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
      </div>

      <div className={styles.twoColGrid}>
        {/* Target Countries */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Admissions Destination Countries</h2>
              <p>Target university regions for {cycleFilter}</p>
            </div>
            <Globe2 size={18} color="#1769ea" />
          </div>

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
        </section>

        {/* Curator Performance Table */}
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Curator Workload Summary</h2>
              <p>Active students assigned vs. max capacity</p>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Curator</th>
                  <th>Assigned</th>
                  <th>Capacity</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {curators.map((cur) => {
                  const count = students.filter(
                    (s) => s.curatorId === cur.id && s.status === "Active",
                  ).length;
                  return (
                    <tr key={cur.id}>
                      <td>
                        <strong>{cur.name}</strong>
                      </td>
                      <td>{count} students</td>
                      <td>{cur.capacity} max</td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            cur.status === "Active"
                              ? styles.badgeSuccess
                              : styles.badgeWarning
                          }`}
                        >
                          {cur.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
