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
import { useLanguage } from "../../../i18n/LanguageContext";

export default function CuratorDashboardPage() {
  const {
    currentCurator,
    students,
    assignments,
    deadlines,
    activities,
  } = useAdmin();
  const { tr } = useLanguage();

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
            {tr("CURATOR WORKSPACE", "РАБОЧЕЕ ПРОСТРАНСТВО КУРАТОРА")}
          </div>
          <h1>{tr(`Welcome back, ${currentCurator.name}`, `С возвращением, ${currentCurator.name}`)}</h1>
          <p>
            {tr(
              `You are mentoring ${activeMyStudents.length} active student${activeMyStudents.length === 1 ? "" : "s"} (${currentCurator.specialization}).`,
              `Вы курируете активных студентов: ${activeMyStudents.length} (${currentCurator.specialization}).`,
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/curator/students" className={styles.secondaryButton}>
            <Users size={15} />
            {tr("My Students", "Мои студенты")}
          </Link>
          <Link href="/curator/assignments" className={styles.primaryButton}>
            <ClipboardCheck size={15} />
            {tr(`Review Queue (${pendingReviews.length})`, `Очередь проверки (${pendingReviews.length})`)}
          </Link>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Students", "Назначенные студенты")}</span>
            <strong>{activeMyStudents.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Reviews", "На проверке")}</span>
            <strong>{pendingReviews.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue Tasks", "Просроченные задания")}</span>
            <strong>{overdueTasks.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <TrendingUp size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Avg. Student Progress", "Средний прогресс")}</span>
            <strong>{avgProgress}%</strong>
          </div>
        </div>
      </section>

      <div className={styles.twoColGrid}>
        {/* Pending Submissions */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Pending Submission Reviews", "Работы на проверке")}</h2>
              <p>{tr("Submissions waiting for your feedback or approval", "Работы, ожидающие отзыва или подтверждения")}</p>
            </div>
            <Link href="/curator/assignments" className={styles.viewAll}>
              {tr("Open queue", "Вся очередь")}
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {pendingReviews.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardCheck size={28} />
              <h3>{tr("All caught up!", "Всё проверено!")}</h3>
              <p>{tr("No pending submissions from your assigned students.", "Нет непроверенных работ от ваших студентов.")}</p>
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
                        {stu?.name || tr("Student", "Студент")} · {tr("Due", "Срок")} {asg.deadline} ·{" "}
                        {(asg.submissions || []).length} {tr("attempts", "поп.")}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <StatusBadge value={asg.status} />
                      <Link
                        href="/curator/assignments"
                        className={styles.smallButton}
                      >
                        {tr("Review", "Проверить")}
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
              <h2>{tr("My Assigned Students", "Мои студенты")}</h2>
              <p>{tr("Quick access to your mentorship roster", "Быстрый доступ к профилям ваших студентов")}</p>
            </div>
            <Link href="/curator/students" className={styles.viewAll}>
              {tr("View all", "Все")}
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {myStudents.length === 0 ? (
            <div className={styles.emptyState}>
              <Users size={28} />
              <h3>{tr("No students assigned", "Студенты не назначены")}</h3>
              <p>{tr("The platform administrator assigns students to your roster.", "Администратор платформы назначает студентов в вашу группу.")}</p>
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
                      {tr("Profile", "Профиль")}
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
              <h2>{tr("Upcoming Deadlines", "Ближайшие дедлайны")}</h2>
              <p>{tr("Milestones for your assigned students", "Ключевые сроки по вашим студентам")}</p>
            </div>
            <Link href="/curator/deadlines" className={styles.viewAll}>
              {tr("All deadlines", "Все дедлайны")}
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <div className={styles.emptyState}>
              <CalendarClock size={28} />
              <h3>{tr("No upcoming deadlines", "Предстоящих дедлайнов нет")}</h3>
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
                        {stu?.name || tr("Student", "Студент")} · {dl.category}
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
              <h2>{tr("My Recent Activity", "Моя активность")}</h2>
              <p>{tr("Reviews, goals, deadlines, and feedback in your roster", "Проверки, цели, дедлайны и отзывы по вашей группе")}</p>
            </div>
            <Link href="/profile/curator" className={styles.viewAll}>
              {tr("Full log", "Весь журнал")}
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {myActivities.length === 0 ? (
            <div className={styles.emptyState}>
              <History size={28} />
              <h3>{tr("No recent activity", "Недавней активности нет")}</h3>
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
