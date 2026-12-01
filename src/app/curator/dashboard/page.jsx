"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  Users,
  Clock3,
  AlertCircle,
  TrendingUp,
  ArrowUpRight,
  CalendarClock,
  ClipboardCheck,
  History,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { StatusBadge } from "../../admin/components/AdminUI";

export default function CuratorDashboardPage() {
  const {
    currentCurator,
    students,
    assignments,
    deadlines,
    activities,
  } = useAdmin();

  const myStudents = useMemo(
    () => students.filter((s) => s.curatorId === currentCurator?.id),
    [students, currentCurator],
  );
  const activeMyStudents = useMemo(
    () => myStudents.filter((s) => s.status === "Active"),
    [myStudents],
  );
  const myStudentIds = useMemo(
    () => new Set(myStudents.map((s) => s.id)),
    [myStudents],
  );

  const myAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.curatorId === currentCurator?.id || myStudentIds.has(a.studentId)),
      ),
    [assignments, currentCurator, myStudentIds],
  );

  const pendingReviews = useMemo(
    () =>
      myAssignments.filter((a) =>
        ["Submitted", "Under Review", "Revision Required"].includes(a.status),
      ),
    [myAssignments],
  );

  const overdueTasks = useMemo(
    () => myAssignments.filter((a) => a.status === "Overdue"),
    [myAssignments],
  );

  const avgProgress = useMemo(() => {
    if (activeMyStudents.length === 0) return 0;
    return Math.round(
      activeMyStudents.reduce((sum, s) => sum + s.progress, 0) /
        activeMyStudents.length,
    );
  }, [activeMyStudents]);

  const upcomingDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => !d.completed && myStudentIds.has(d.studentId))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 5),
    [deadlines, myStudentIds],
  );

  const myActivities = useMemo(
    () =>
      activities
        .filter(
          (act) =>
            act.curatorId === currentCurator?.id ||
            act.actor === currentCurator?.name ||
            (act.studentId && myStudentIds.has(act.studentId)),
        )
        .slice(0, 6),
    [activities, currentCurator, myStudentIds],
  );

  if (!currentCurator) return null;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            CURATOR WORKSPACE
          </div>
          <h1>Welcome back, {currentCurator.name}</h1>
          <p>
            You are mentoring {activeMyStudents.length} active student
            {activeMyStudents.length === 1 ? "" : "s"} ({currentCurator.specialization}).
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/curator/students" className={styles.secondaryButton}>
            <Users size={15} />
            My Students
          </Link>
          <Link href="/curator/assignments" className={styles.primaryButton}>
            <ClipboardCheck size={15} />
            Review Queue ({pendingReviews.length})
          </Link>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Assigned Students</span>
            <strong>{activeMyStudents.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Pending Reviews</span>
            <strong>{pendingReviews.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Overdue Tasks</span>
            <strong>{overdueTasks.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <TrendingUp size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Avg. Student Progress</span>
            <strong>{avgProgress}%</strong>
          </div>
        </div>
      </section>

      <div className={styles.twoColGrid}>
        {/* Pending Submissions */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Pending Submission Reviews</h2>
              <p>Submissions waiting for your feedback or approval</p>
            </div>
            <Link href="/curator/assignments" className={styles.viewAll}>
              Open queue
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {pendingReviews.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardCheck size={28} />
              <h3>All caught up!</h3>
              <p>No pending submissions from your assigned students.</p>
            </div>
          ) : (
            <div className={styles.listStack}>
              {pendingReviews.map((asg) => {
                const stuId = asg.studentId || asg.assignedStudentIds?.[0];
                const stu = myStudents.find((s) => s.id === stuId);
                return (
                  <div className={styles.listRow} key={asg.id}>
                    <div className={styles.personMeta}>
                      <strong>{asg.title}</strong>
                      <span>
                        {stu?.name || "Student"} · Due {asg.deadline} ·{" "}
                        {(asg.submissions || []).length} attempts
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <StatusBadge value={asg.status} />
                      <Link
                        href="/curator/assignments"
                        className={styles.smallButton}
                      >
                        Review
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* My Students Overview */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>My Assigned Students</h2>
              <p>Quick access to your mentorship roster</p>
            </div>
            <Link href="/curator/students" className={styles.viewAll}>
              View all
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {myStudents.length === 0 ? (
            <div className={styles.emptyState}>
              <Users size={28} />
              <h3>No students assigned</h3>
              <p>The platform administrator assigns students to your roster.</p>
            </div>
          ) : (
            <div className={styles.listStack}>
              {myStudents.slice(0, 5).map((stu) => (
                <div className={styles.listRow} key={stu.id}>
                  <div className={styles.personCell}>
                    <div className={styles.avatarSm}>{stu.initials}</div>
                    <div className={styles.personMeta}>
                      <strong>{stu.name}</strong>
                      <span>
                        {stu.major} · {stu.cycle}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "#1769ea" }}>
                      {stu.progress}%
                    </span>
                    <Link
                      href={`/curator/students/${stu.id}`}
                      className={styles.smallButton}
                    >
                      Profile
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Deadlines */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Upcoming Deadlines</h2>
              <p>Milestones for your assigned students</p>
            </div>
            <Link href="/curator/deadlines" className={styles.viewAll}>
              All deadlines
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <div className={styles.emptyState}>
              <CalendarClock size={28} />
              <h3>No upcoming deadlines</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {upcomingDeadlines.map((dl) => {
                const stu = myStudents.find((s) => s.id === dl.studentId);
                return (
                  <div className={styles.listRow} key={dl.id}>
                    <div className={styles.personMeta}>
                      <strong>{dl.title}</strong>
                      <span>
                        {stu?.name || "Student"} · {dl.category}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 650 }}>
                        {dl.date}
                      </span>
                      <StatusBadge value={dl.urgent ? "Urgent" : "In Progress"} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* My Activity */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>My Recent Activity</h2>
              <p>Reviews, goals, deadlines, and feedback in your roster</p>
            </div>
            <Link href="/profile/curator" className={styles.viewAll}>
              Full log
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {myActivities.length === 0 ? (
            <div className={styles.emptyState}>
              <History size={28} />
              <h3>No recent activity</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {myActivities.map((act) => (
                <div className={styles.listRow} key={act.id}>
                  <div className={styles.personMeta}>
                    <strong>
                      {act.actor}{" "}
                      <span style={{ fontWeight: 400, color: "#475569" }}>
                        {act.action}
                      </span>
                    </strong>
                    <span>{act.time}</span>
                  </div>
                  <span className={`${styles.badge} ${styles.badgeBlue}`}>
                    {act.category || act.type}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
