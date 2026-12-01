"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  UserCheck,
  Archive,
  ShieldAlert,
  Clock3,
  AlertCircle,
  CalendarClock,
  GraduationCap,
  ArrowUpRight,
  ChevronRight,
  CheckCircle2,
  UserPlus,
  X,
  Activity,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

function formatDeadlineBadge(dateStr) {
  const date = new Date(`${dateStr}T12:00:00`);
  const day = String(date.getDate()).padStart(2, "0");
  const month = date
    .toLocaleDateString("en-US", { month: "short" })
    .toUpperCase();
  const today = new Date("2026-12-01T12:00:00");
  const diffDays = Math.ceil((date - today) / (1000 * 60 * 60 * 24));
  const remaining =
    diffDays < 0
      ? `${Math.abs(diffDays)}d overdue`
      : diffDays === 0
        ? "Due today"
        : `${diffDays}d left`;

  return { day, month, remaining, isOverdue: diffDays < 0 };
}

export default function AdminDashboardPage() {
  const {
    students,
    curators,
    assignments,
    deadlines,
    activities,
    metrics,
    assignCuratorToStudent,
  } = useAdmin();

  const [assignModalStudent, setAssignModalStudent] = useState(null);
  const [selectedCuratorId, setSelectedCuratorId] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");

  const statCards = [
    {
      label: "Total Students",
      value: metrics.totalStudents,
      icon: Users,
      tone: "primary",
      href: "/admin/students",
    },
    {
      label: "Active Students",
      value: metrics.activeStudentsCount,
      icon: CheckCircle2,
      tone: "success",
      href: "/admin/students?status=Active",
    },
    {
      label: "Archived Students",
      value: metrics.archivedStudentsCount,
      icon: Archive,
      tone: "neutral",
      href: "/admin/students?status=Archived",
    },
    {
      label: "Total Curators",
      value: metrics.totalCurators,
      icon: UserCheck,
      tone: "purple",
      href: "/admin/curators",
    },
    {
      label: "Students Without Curator",
      value: metrics.studentsWithoutCuratorCount,
      icon: ShieldAlert,
      tone: "warning",
      href: "/admin/students?curator=unassigned",
    },
    {
      label: "Pending Assignments",
      value: metrics.pendingAssignmentsCount,
      icon: Clock3,
      tone: "primary",
      href: "/admin/assignments",
    },
    {
      label: "Overdue Assignments",
      value: metrics.overdueAssignmentsCount,
      icon: AlertCircle,
      tone: "danger",
      href: "/admin/assignments?status=Overdue",
    },
    {
      label: "Upcoming Deadlines",
      value: metrics.upcomingDeadlinesCount,
      icon: CalendarClock,
      tone: "warning",
      href: "/admin/deadlines",
    },
  ];

  const studentsRequiringAttention = useMemo(() => {
    return students.filter(
      (s) =>
        s.status === "Active" &&
        (!s.curatorId || s.progress < 50 || Boolean(s.attentionReason)),
    );
  }, [students]);

  const upcomingDeadlines = useMemo(() => {
    return [...deadlines]
      .filter((d) => !d.completed)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);
  }, [deadlines]);

  const assignmentBreakdown = useMemo(() => {
    const activeList = assignments.filter((a) => !a.archived);
    const total = activeList.length || 1;
    const statuses = [
      { label: "Completed", color: "#199565" },
      { label: "Submitted", color: "#1769ea" },
      { label: "Under Review", color: "#3b82f6" },
      { label: "In Progress", color: "#6f49d8" },
      { label: "Revision Required", color: "#dc9227" },
      { label: "Overdue", color: "#df5555" },
    ];
    return statuses.map((item) => {
      const count = activeList.filter((a) => a.status === item.label).length;
      return {
        ...item,
        count,
        percent: Math.round((count / total) * 100),
      };
    });
  }, [assignments]);

  const filteredActivities = useMemo(() => {
    if (activityFilter === "all") return activities.slice(0, 5);
    return activities.filter((a) => a.type === activityFilter).slice(0, 5);
  }, [activities, activityFilter]);

  function openAssignModal(student) {
    setAssignModalStudent(student);
    setSelectedCuratorId(student.curatorId || curators[0]?.id || "");
  }

  function handleAssignSubmit(e) {
    e.preventDefault();
    if (!assignModalStudent) return;
    assignCuratorToStudent(assignModalStudent.id, selectedCuratorId);
    setAssignModalStudent(null);
  }

  const getStudentName = (studentId) =>
    students.find((s) => s.id === studentId)?.name || "Student";

  return (
    <div>
      {/* Page Header */}
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            ADMINISTRATION OVERVIEW
          </div>
          <h1>Platform Dashboard</h1>
          <p>
            Monitor student progress, curator assignments, deadlines, and review
            queues across WISE.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/admin/reports" className={styles.secondaryButton}>
            View reports
          </Link>
          <Link href="/admin/students" className={styles.primaryButton}>
            <UserPlus size={16} />
            Manage students
          </Link>
        </div>
      </section>

      {/* Overall Average Student Progress */}
      <section className={styles.heroCard}>
        <div className={styles.heroTop}>
          <div>
            <span className={styles.heroEyebrow}>COHORT READINESS</span>
            <h2>Average Student Progress</h2>
            <p>
              Aggregated milestone completion across{" "}
              {metrics.activeStudentsCount} active students in current cycles.
            </p>
          </div>
          <div className={styles.heroValue}>{metrics.avgProgress}%</div>
        </div>

        <div className={styles.heroTrack}>
          <div
            className={styles.heroFill}
            style={{ width: `${metrics.avgProgress}%` }}
          />
        </div>

        <div className={styles.heroBottom}>
          <span>
            <GraduationCap size={16} />
            {metrics.studentsWithoutCuratorCount === 0
              ? "All active students have an assigned curator"
              : `${metrics.studentsWithoutCuratorCount} active students waiting for curator assignment`}
          </span>
          <Link href="/admin/goals">
            Explore goals &amp; plans <ArrowUpRight size={15} />
          </Link>
        </div>
      </section>

      {/* 8 KPI Stat Cards */}
      <section className={styles.statsGrid4} aria-label="Key platform metrics">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link href={card.href} key={card.label} className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles[card.tone]}`}>
                <Icon size={20} />
              </div>

              <div className={styles.statInfo}>
                <span>{card.label}</span>
                <strong>{card.value}</strong>
              </div>

              <ArrowUpRight size={16} className={styles.statArrow} />
            </Link>
          );
        })}
      </section>

      {/* Main Two-Column Content */}
      <div className={styles.dashboardGrid}>
        <div className={styles.columnStack}>
          {/* Students Requiring Attention */}
          <section className={styles.panelFlush}>
            <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
              <div>
                <h2>Students Requiring Attention</h2>
                <p>
                  Unassigned students, overdue tasks, or urgent upcoming
                  milestones
                </p>
              </div>
              <Link href="/admin/students" className={styles.viewAll}>
                All students <ChevronRight size={15} />
              </Link>
            </div>

            {studentsRequiringAttention.length === 0 ? (
              <div className={styles.emptyState}>
                <CheckCircle2 size={28} color="#199565" />
                <h3>Everything looks healthy</h3>
                <p>No active students are currently flagged for attention.</p>
              </div>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Issue</th>
                      <th>Progress</th>
                      <th style={{ textAlign: "right" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentsRequiringAttention.map((student) => {
                      const curator = curators.find(
                        (c) => c.id === student.curatorId,
                      );
                      return (
                        <tr key={student.id}>
                          <td>
                            <Link
                              href={`/admin/students/${student.id}`}
                              className={styles.personCell}
                              style={{ textDecoration: "none" }}
                            >
                              <div className={styles.avatarSm}>
                                {student.initials}
                              </div>
                              <div className={styles.personMeta}>
                                <strong>{student.name}</strong>
                                <span>
                                  {curator ? curator.name : "No curator"} ·{" "}
                                  {student.cycle}
                                </span>
                              </div>
                            </Link>
                          </td>
                          <td>
                            <span
                              className={`${styles.badge} ${
                                !student.curatorId
                                  ? styles.badgeWarning
                                  : styles.badgeDanger
                              }`}
                            >
                              {student.attentionReason || "Low progress"}
                            </span>
                          </td>
                          <td>
                            <div className={styles.progressMiniWrap}>
                              <div className={styles.progressMiniTrack}>
                                <div
                                  className={styles.progressMiniFill}
                                  style={{ width: `${student.progress}%` }}
                                />
                              </div>
                              <span className={styles.progressMiniLabel}>
                                {student.progress}%
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.smallButton}
                                onClick={() => openAssignModal(student)}
                              >
                                {student.curatorId
                                  ? "Reassign"
                                  : "Assign curator"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Assignment Review Overview */}
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Assignment Review Overview</h2>
                <p>
                  Status distribution across{" "}
                  {assignments.filter((a) => !a.archived).length} active
                  assignments
                </p>
              </div>
              <Link href="/admin/assignments" className={styles.viewAll}>
                Review queue <ChevronRight size={15} />
              </Link>
            </div>

            <div className={styles.barChartRow}>
              {assignmentBreakdown.map((row) => (
                <div className={styles.barChartItem} key={row.label}>
                  <div className={styles.barChartHead}>
                    <span>{row.label}</span>
                    <strong>
                      {row.count} ({row.percent}%)
                    </strong>
                  </div>
                  <div className={styles.barChartTrack}>
                    <div
                      className={styles.barChartFill}
                      style={{
                        width: `${row.percent}%`,
                        background: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className={styles.columnStack}>
          {/* Upcoming Deadlines */}
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Upcoming Deadlines</h2>
                <p>Nearest student milestones and submissions</p>
              </div>
              <Link href="/admin/deadlines" className={styles.viewAll}>
                View all <ChevronRight size={15} />
              </Link>
            </div>

            <div className={styles.listStack}>
              {upcomingDeadlines.map((item) => {
                const badge = formatDeadlineBadge(item.date);
                return (
                  <div className={styles.listRow} key={item.id}>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 12 }}
                    >
                      <div
                        className={`${styles.deadlineDate} ${
                          item.urgent || badge.isOverdue
                            ? styles.deadlineDateUrgent
                            : ""
                        }`}
                      >
                        <strong>{badge.day}</strong>
                        <span>{badge.month}</span>
                      </div>
                      <div className={styles.personMeta}>
                        <strong>{item.title}</strong>
                        <span>
                          {getStudentName(item.studentId)} · {item.category}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`${styles.badge} ${
                        badge.isOverdue
                          ? styles.badgeDanger
                          : item.urgent
                            ? styles.badgeWarning
                            : styles.badgeBlue
                      }`}
                    >
                      {badge.remaining}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Recent Activity */}
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>Recent Activity</h2>
                <p>Latest updates from students and curators</p>
              </div>
              <select
                aria-label="Filter activity type"
                className={styles.selectInput}
                style={{ height: 32, fontSize: 12 }}
                value={activityFilter}
                onChange={(e) => setActivityFilter(e.target.value)}
              >
                <option value="all">All events</option>
                <option value="assignment">Assignments</option>
                <option value="review">Reviews</option>
                <option value="student">Students</option>
                <option value="alert">Alerts</option>
              </select>
            </div>

            <div className={styles.listStack}>
              {filteredActivities.length === 0 ? (
                <p style={{ fontSize: 13, color: "#7d8ba0" }}>
                  No recent events in this category.
                </p>
              ) : (
                filteredActivities.map((act) => {
                  const dotColor =
                    act.type === "alert"
                      ? "#df5555"
                      : act.type === "review"
                        ? "#199565"
                        : act.type === "assignment"
                          ? "#1769ea"
                          : "#8b5cf6";

                  return (
                    <div
                      className={styles.listRow}
                      key={act.id}
                      style={{ alignItems: "flex-start" }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 10,
                        }}
                      >
                        <span
                          className={styles.activityDot}
                          style={{ background: dotColor }}
                        />
                        <div className={styles.personMeta}>
                          <strong style={{ fontWeight: 600 }}>
                            {act.actor}{" "}
                            <span style={{ fontWeight: 400, color: "#4b5b73" }}>
                              {act.action}
                            </span>
                          </strong>
                          <span>{act.time}</span>
                        </div>
                      </div>
                      <Activity size={14} color="#cbd5e1" />
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Assign Curator Modal */}
      {assignModalStudent && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAssignModalStudent(null);
          }}
        >
          <form className={styles.modal} onSubmit={handleAssignSubmit}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Assign Curator</h2>
                <p>
                  Select a curator for {assignModalStudent.name} (
                  {assignModalStudent.major})
                </p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setAssignModalStudent(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label htmlFor="dash-curator-select">Curator</label>
              <select
                id="dash-curator-select"
                value={selectedCuratorId}
                onChange={(e) => setSelectedCuratorId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {curators.map((cur) => {
                  const assignedCount = students.filter(
                    (s) => s.curatorId === cur.id && s.status === "Active",
                  ).length;
                  return (
                    <option key={cur.id} value={cur.id}>
                      {cur.name} — {assignedCount}/{cur.capacity} students (
                      {cur.status})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setAssignModalStudent(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save assignment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
