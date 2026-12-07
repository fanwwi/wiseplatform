"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Clock3,
  GraduationCap,
  History,
  RefreshCw,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { goalsApi } from "../../../lib/services/goalsApi";
import { applicationsApi } from "../../../lib/services/applicationsApi";
import { reportsApi } from "../../../lib/services/reportsApi";

export default function CuratorDashboardPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { tr } = useLanguage();
  const curatorId = user?.curatorProfileId || null;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [curator, setCurator] = useState(null);
  const [workload, setWorkload] = useState(null);
  const [assignedRows, setAssignedRows] = useState([]);
  const [goalStats, setGoalStats] = useState({ total: 0, readyForReview: 0, approved: 0 });
  const [appCount, setAppCount] = useState(0);
  const [activities, setActivities] = useState([]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !curatorId) return;
    let active = true;

    async function load() {
      try {
        const [profileData, workloadData, studentsRes, logsRes] = await Promise.all([
          curatorsApi.getById(curatorId),
          curatorsApi.getMyWorkload(),
          curatorsApi.getMyStudents({ page: 1, limit: 50 }),
          reportsApi.listActivityLogs({ limit: 12 }),
        ]);
        if (!active) return;

        setCurator(profileData);
        setWorkload(workloadData);
        const rows = (studentsRes.data || []).filter((r) => r.student);
        setAssignedRows(rows);
        setActivities(logsRes || []);

        if (rows.length > 0) {
          const [goalSets, appSets] = await Promise.all([
            Promise.allSettled(rows.map((r) => goalsApi.listByStudent(r.student.id))),
            Promise.allSettled(rows.map((r) => applicationsApi.listByStudent(r.student.id))),
          ]);
          if (!active) return;

          let total = 0;
          let readyForReview = 0;
          let approved = 0;
          for (const g of goalSets) {
            if (g.status === "fulfilled") {
              total += g.value.goals.length;
              readyForReview += g.value.goals.filter(
                (item) => item.rawStatus === "READY_FOR_REVIEW",
              ).length;
              approved += g.value.goals.filter(
                (item) => item.rawStatus === "COMPLETED",
              ).length;
            }
          }
          setGoalStats({ total, readyForReview, approved });

          let apps = 0;
          for (const a of appSets) {
            if (a.status === "fulfilled") apps += a.value.length;
          }
          setAppCount(apps);
        } else {
          setGoalStats({ total: 0, readyForReview: 0, approved: 0 });
          setAppCount(0);
        }

        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load curator dashboard.", "Не удалось загрузить дашборд."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [authLoading, curatorId, reloadTick, tr]);

  const effectiveLoading = authLoading || (Boolean(curatorId) && loading);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("CURATOR WORKSPACE", "РАБОЧЕЕ ПРОСТРАНСТВО КУРАТОРА")}
          </div>
          <h1>
            {tr(
              `Welcome back, ${curator?.name || user?.fullName || "Curator"}`,
              `С возвращением, ${curator?.name || user?.fullName || "Куратор"}`,
            )}
          </h1>
          <p>
            {tr(
              `Mentoring ${workload?.activeStudentCount ?? 0} assigned student(s) (${workload?.activePrimaryCount ?? 0} Primary · ${workload?.activeSecondaryCount ?? 0} Secondary).`,
              `Назначено студентов: ${workload?.activeStudentCount ?? 0} (осн.: ${workload?.activePrimaryCount ?? 0}, доп.: ${workload?.activeSecondaryCount ?? 0}).`,
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={reload}
            disabled={effectiveLoading}
          >
            <RefreshCw size={14} />
            {tr("Refresh", "Обновить")}
          </button>
          <Link href="/curator/students" className={styles.secondaryButton}>
            <Users size={15} />
            {tr("My Students", "Мои студенты")}
          </Link>
          <Link href="/curator/goals" className={styles.primaryButton}>
            <Target size={15} />
            {tr(`Goals (${goalStats.readyForReview} review)`, `Цели (${goalStats.readyForReview} на проверке)`)}
          </Link>
        </div>
      </section>

      {error && (
        <div className={styles.panel} style={{ marginBottom: 18 }}>
          <div className={styles.emptyState}>
            <h3>{tr("Could not load dashboard", "Ошибка загрузки")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={reload}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        </div>
      )}

      <section className={styles.statsGrid4}>
        <Link href="/curator/students" className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Students", "Назначенные студенты")}</span>
            <strong>{loading ? "…" : workload?.activeStudentCount ?? 0}</strong>
            <small style={{ color: "#64748b", fontSize: 11.5 }}>
              {tr("Utilization", "Загрузка")}: {workload?.workloadUtilizationPercent ?? 0}%
            </small>
          </div>
        </Link>

        <Link href="/curator/goals" className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Goals / Pending Review", "Цели / На проверке")}</span>
            <strong>
              {loading ? "…" : `${goalStats.total} / ${goalStats.readyForReview}`}
            </strong>
          </div>
        </Link>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <TrendingUp size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Avg. Student Progress", "Средний прогресс")}</span>
            <strong>{loading ? "…" : `${workload?.averageStudentProgressPercent ?? 0}%`}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <GraduationCap size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Tracked Applications", "Заявки в вузы")}</span>
            <strong>{loading ? "…" : appCount}</strong>
            <small style={{ color: "#64748b", fontSize: 11.5 }}>
              {tr("Overdue tasks", "Просрочено")}: {workload?.overdueAssignmentsCount ?? 0}
            </small>
          </div>
        </div>
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 18,
          marginTop: 18,
        }}
      >
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("My Assigned Students", "Мои назначенные студенты")}</h2>
              <p>{tr("Primary assignments support full coaching; Secondary are read-only.", "Основные — полный доступ; дополнительные — только чтение.")}</p>
            </div>
            <Link href="/profile/curator" className={styles.smallButton}>
              {tr("My Profile", "Мой профиль")}
            </Link>
          </div>

          {assignedRows.length === 0 ? (
            <div className={styles.emptyState}>
              <Users size={24} />
              <p>{tr("No students currently assigned to you.", "У вас пока нет назначенных студентов.")}</p>
            </div>
          ) : (
            <div className={styles.listStack}>
              {assignedRows.map((row) => {
                const s = row.student;
                const effectiveLoading = authLoading || (Boolean(curatorId) && loading);

  return (
                  <div key={row.assignmentId} className={styles.listRow}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Link
                          href={`/curator/students/${s.id}`}
                          style={{ fontWeight: 600, color: "#1769ea" }}
                        >
                          {s.name}
                        </Link>
                        <span
                          className={`${styles.badge} ${
                            row.assignmentRole === "PRIMARY"
                              ? styles.badgeBlue
                              : styles.badgeGray
                          }`}
                        >
                          {row.assignmentRole}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        {s.email} · {tr("Progress", "Прогресс")}: {s.progress}%
                      </div>
                    </div>
                    <Link
                      href={`/curator/students/${s.id}`}
                      className={styles.smallButton}
                    >
                      {tr("Open", "Открыть")} <ArrowUpRight size={13} />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Recent Activity", "Последняя активность")}</h2>
              <p>{tr("Curator-scoped audit log events.", "События по вашим студентам.")}</p>
            </div>
            <History size={18} color="#1769ea" />
          </div>

          {activities.length === 0 ? (
            <div className={styles.emptyState}>
              <AlertCircle size={22} />
              <p>{tr("No recent activity yet.", "Событий пока нет.")}</p>
            </div>
          ) : (
            <div className={styles.listStack}>
              {activities.map((a) => (
                <div key={a.id} className={styles.listRow}>
                  <div>
                    <strong style={{ fontSize: 13.5 }}>{a.description}</strong>
                    <div style={{ fontSize: 12, color: "#64748b" }}>{a.category}</div>
                  </div>
                  <span style={{ fontSize: 12, color: "#94a3b8" }}>{a.date}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
