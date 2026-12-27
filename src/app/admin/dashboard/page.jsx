"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Archive,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  Clock3,
  GraduationCap,
  RefreshCw,
  ShieldAlert,
  Target,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { Modal, StatusBadge } from "../components/AdminUI";
import WiseSelect from "../../../components/common/WiseSelect";
import MyStaffTasksWorkspace from "../../../components/tasks/MyStaffTasksWorkspace";
import { useLanguage } from "../../../i18n/LanguageContext";
import { formatShortDate } from "../../../lib/formatters";
import { reportsApi } from "../../../lib/services/reportsApi";
import { studentsApi } from "../../../lib/services/studentsApi";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { universitiesApi } from "../../../lib/services/universitiesApi";
import { goalsApi } from "../../../lib/services/goalsApi";
import { applicationsApi } from "../../../lib/services/applicationsApi";

export default function AdminDashboardPage() {
  const { tr, lang } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [overview, setOverview] = useState({
    activeStudents: 0,
    activeCurators: 0,
    overdueAssignments: 0,
    inactiveStudentsThresholdDays: 2,
    inactiveStudentsCount: 0,
    inactiveStudents: [],
  });
  const [studentTotals, setStudentTotals] = useState({
    total: 0,
    archived: 0,
    unassigned: 0,
  });
  const [activeStudents, setActiveStudents] = useState([]);
  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [catalogStats, setCatalogStats] = useState({ universities: 0, cycles: 0 });
  const [domainMetrics, setDomainMetrics] = useState({
    totalGoals: 0,
    approvedGoals: 0,
    readyForReviewGoals: 0,
    totalApplications: 0,
    coveredStudents: 0,
    totalActiveStudents: 0,
  });

  // Quick Primary Curator assignment modal
  const [assignModalStudent, setAssignModalStudent] = useState(null);
  const [selectedCuratorId, setSelectedCuratorId] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState("");
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [
          overviewRes,
          allStuRes,
          archivedStuRes,
          unassignedStuRes,
          activeStuRes,
          curatorsRes,
          mentorsRes,
          unisRes,
          cyclesRes,
        ] = await Promise.all([
          reportsApi.getOverview(),
          studentsApi.list({ page: 1, limit: 1, includeArchived: true }),
          studentsApi.list({ page: 1, limit: 1, status: "ARCHIVED", includeArchived: true }),
          studentsApi.list({ page: 1, limit: 1, status: "ACTIVE", unassignedOnly: true }),
          studentsApi.list({ page: 1, limit: 50, status: "ACTIVE" }),
          curatorsApi.list({ page: 1, limit: 50, includeArchived: false }),
          mentorsApi.list({ page: 1, limit: 50, includeArchived: false }),
          universitiesApi.list({ page: 1, limit: 1 }),
          universitiesApi.listCycles(),
        ]);

        if (!active) return;

        setOverview(overviewRes);
        setStudentTotals({
          total: allStuRes.meta.total,
          archived: archivedStuRes.meta.total,
          unassigned: unassignedStuRes.meta.total,
        });
        const stuList = activeStuRes.data || [];
        setActiveStudents(stuList);
        setCurators(curatorsRes.data || []);
        setMentors(mentorsRes.data || []);
        setCatalogStats({
          universities: unisRes.meta.total,
          cycles: (cyclesRes || []).length,
        });

        // Aggregate real goals & applications across loaded active students (up to 50)
        if (stuList.length > 0) {
          const [goalSets, appSets] = await Promise.all([
            Promise.allSettled(stuList.map((s) => goalsApi.listByStudent(s.id))),
            Promise.allSettled(stuList.map((s) => applicationsApi.listByStudent(s.id))),
          ]);
          if (!active) return;

          let totalGoals = 0;
          let approvedGoals = 0;
          let readyForReviewGoals = 0;
          for (const g of goalSets) {
            if (g.status === "fulfilled") {
              totalGoals += g.value.goals.length;
              approvedGoals += g.value.goals.filter(
                (item) => item.rawStatus === "COMPLETED",
              ).length;
              readyForReviewGoals += g.value.goals.filter(
                (item) => item.rawStatus === "READY_FOR_REVIEW",
              ).length;
            }
          }

          let totalApplications = 0;
          for (const a of appSets) {
            if (a.status === "fulfilled") {
              totalApplications += a.value.length;
            }
          }

          setDomainMetrics({
            totalGoals,
            approvedGoals,
            readyForReviewGoals,
            totalApplications,
            coveredStudents: stuList.length,
            totalActiveStudents: overviewRes.activeStudents,
          });
        } else {
          setDomainMetrics({
            totalGoals: 0,
            approvedGoals: 0,
            readyForReviewGoals: 0,
            totalApplications: 0,
            coveredStudents: 0,
            totalActiveStudents: 0,
          });
        }

        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load dashboard.", "Не удалось загрузить дашборд."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  async function handleQuickAssign(e) {
    e.preventDefault();
    if (!assignModalStudent || !selectedCuratorId) return;
    setAssignBusy(true);
    setAssignError("");
    try {
      await studentsApi.assignPrimaryCurator(assignModalStudent.id, {
        curatorId: selectedCuratorId,
      });
      setAssignModalStudent(null);
      setFeedback({
        type: "success",
        text: tr("Primary curator assigned.", "Основной куратор назначен."),
      });
      reload();
    } catch (err) {
      setAssignError(
        err instanceof Error ? err.message : tr("Failed to assign curator.", "Не удалось назначить куратора."),
      );
    } finally {
      setAssignBusy(false);
    }
  }

  const activeCurators = curators.filter(
    (c) => c.rawStatus === "ACTIVE" && !c.isArchived,
  );
  const attentionStudents = activeStudents.filter(
    (s) => !s.curatorId || Boolean(s.attentionReason),
  );
  const inactivityThresholdDays = Number(overview.inactiveStudentsThresholdDays) || 2;
  const inactiveStudents = Array.isArray(overview.inactiveStudents)
    ? overview.inactiveStudents
    : [];

  function buildRemindHref(item) {
    const params = new URLSearchParams({
      remind: "1",
      studentId: item.id,
      studentName: item.name || "",
      inactiveDays: String(item.inactiveDays ?? inactivityThresholdDays),
    });
    if (item.curatorId) {
      params.set("curatorId", item.curatorId);
    }
    if (item.mentorId) {
      params.set("mentorId", item.mentorId);
    }
    return `/admin/notifications?${params.toString()}`;
  }

  const statCards = [
    {
      label: tr("Total Students", "Всего студентов"),
      value: studentTotals.total,
      icon: Users,
      tone: "primary",
      href: "/admin/students",
    },
    {
      label: tr("Active Students", "Активные студенты"),
      value: overview.activeStudents,
      icon: CheckCircle2,
      tone: "success",
      href: "/admin/students?status=Active",
    },
    {
      label: tr("Archived Students", "В архиве"),
      value: studentTotals.archived,
      icon: Archive,
      tone: "neutral",
      href: "/admin/students?status=Archived",
    },
    {
      label: tr("Active Curators", "Активные кураторы"),
      value: overview.activeCurators,
      icon: UserCheck,
      tone: "purple",
      href: "/admin/curators",
    },
    {
      label: tr("Without Curator", "Без куратора"),
      value: studentTotals.unassigned,
      icon: ShieldAlert,
      tone: "warning",
      href: "/admin/students?curator=unassigned",
    },
    {
      label: tr("Active Goals (Approved)", "Цели (утверждено)"),
      value: `${domainMetrics.totalGoals} (${domainMetrics.approvedGoals})`,
      icon: Target,
      tone: "primary",
      href: "/admin/goals",
    },
    {
      label: tr("Student Applications", "Заявки в вузы"),
      value: domainMetrics.totalApplications,
      icon: GraduationCap,
      tone: "success",
      href: "/admin/students",
    },
    {
      label: tr("Overdue Assignments", "Просроченные задания"),
      value: overview.overdueAssignments,
      icon: AlertCircle,
      tone: "danger",
      href: "/admin/assignments",
    },
    {
      label: tr(
        `No Work > ${inactivityThresholdDays}d`,
        `Без работы > ${inactivityThresholdDays} дн.`,
      ),
      value: overview.inactiveStudentsCount ?? inactiveStudents.length,
      icon: Clock3,
      tone: (overview.inactiveStudentsCount ?? inactiveStudents.length) > 0 ? "warning" : "success",
      href: "#inactive-students",
    },
  ];

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("LIVE PLATFORM OVERVIEW", "АКТУАЛЬНАЯ СВОДКА ПЛАТФОРМЫ")}
          </div>
          <h1>{tr("Admin Dashboard", "Панель администратора")}</h1>
          <p>
            {tr(
              `Real-time PostgreSQL metrics · ${catalogStats.universities} catalog universities · ${catalogStats.cycles} admission cycle(s).`,
              `Реальные данные из PostgreSQL · вузов в каталоге: ${catalogStats.universities} · циклов поступления: ${catalogStats.cycles}.`,
            )}
            {domainMetrics.totalActiveStudents > domainMetrics.coveredStudents
              ? ` ${tr(
                  `(Goal & application totals reflect the first ${domainMetrics.coveredStudents} of ${domainMetrics.totalActiveStudents} active students.)`,
                  `(Сводка по целям и заявкам охватывает первые ${domainMetrics.coveredStudents} из ${domainMetrics.totalActiveStudents} активных студентов.)`,
                )}`
              : ""}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw size={14} />
            {tr("Refresh", "Обновить")}
          </button>
          <Link href="/admin/students" className={styles.primaryButton}>
            <Users size={15} />
            {tr("Manage Students", "Студенты")}
          </Link>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          style={{
            marginBottom: 16,
            padding: "12px 16px",
            borderRadius: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: feedback.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            color: feedback.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className={styles.panel} style={{ marginBottom: 18 }}>
          <div className={styles.emptyState}>
            <h3>{tr("Could not load dashboard", "Ошибка загрузки дашборда")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={reload}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        </div>
      )}

      <section className={styles.statsGrid4}>
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} href={card.href} className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles[card.tone]}`}>
                <Icon size={20} />
              </div>
              <div className={styles.statInfo}>
                <span>{card.label}</span>
                <strong>{loading ? "…" : card.value}</strong>
              </div>
              <ArrowUpRight size={15} style={{ marginLeft: "auto", color: "var(--wise-muted-2)" }} />
            </Link>
          );
        })}
      </section>

      {/* Students Without Activity (> 2 Days) */}
      <section
        id="inactive-students"
        className={styles.panel}
        style={{
          marginTop: 18,
          borderColor:
            inactiveStudents.length > 0 ? "var(--wise-orange-border)" : undefined,
        }}
      >
        <div className={styles.panelHeader}>
          <div>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Clock3 size={18} style={{ color: "var(--wise-orange-dot)" }} />
              {tr(
                `Students Without Work (> ${inactivityThresholdDays} Days)`,
                `Ученики без работы больше ${inactivityThresholdDays} дней`,
              )}
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "2px 9px",
                  borderRadius: 999,
                  background:
                    inactiveStudents.length > 0
                      ? "var(--wise-orange-bg)"
                      : "var(--wise-success-bg)",
                  color:
                    inactiveStudents.length > 0
                      ? "var(--wise-orange-text)"
                      : "var(--wise-success-text)",
                  border: `1px solid ${
                    inactiveStudents.length > 0
                      ? "var(--wise-orange-border)"
                      : "var(--wise-success-border)"
                  }`,
                }}
              >
                {inactiveStudents.length}
              </span>
            </h2>
            <p>
              {tr(
                `Active students with no recorded curator work for more than ${inactivityThresholdDays} days. Click Remind to notify their curator.`,
                `Активные ученики, по которым не велась работа более ${inactivityThresholdDays} дней. Нажмите «Напомнить», чтобы отправить напоминание куратору.`,
              )}
            </p>
          </div>
          <Link
            href="/admin/notifications?remind=1"
            className={styles.smallButton}
          >
            <BellRing size={13} />
            {tr("Remind Curators / Mentors", "Напомнить кураторам / менторам")}
          </Link>
        </div>

        {loading ? (
          <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
            {tr("Checking student activity...", "Проверяем активность по ученикам...")}
          </p>
        ) : inactiveStudents.length === 0 ? (
          <p style={{ color: "var(--wise-success-text)", fontSize: 13.5, fontWeight: 600 }}>
            {tr(
              `Great! All active students have had recorded work within the last ${inactivityThresholdDays} days.`,
              `Отлично! По всем активным ученикам велась работа за последние ${inactivityThresholdDays} дня.`,
            )}
          </p>
        ) : (
          <div className={styles.listStack}>
            {inactiveStudents.map((s) => {
              const isSevere = s.inactiveDays >= 5;
              return (
                <div
                  key={s.id}
                  className={styles.listRow}
                  style={{
                    borderLeft: `4px solid ${isSevere ? "#dc2626" : "#f97316"}`,
                    paddingLeft: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Link
                        href={`/admin/students/${s.id}`}
                        style={{ fontWeight: 700, color: "var(--wise-accent-text)" }}
                      >
                        {s.name}
                      </Link>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: isSevere
                            ? "var(--wise-danger-bg)"
                            : "var(--wise-orange-bg)",
                          color: isSevere
                            ? "var(--wise-danger-text)"
                            : "var(--wise-orange-text)",
                          border: `1px solid ${
                            isSevere
                              ? "var(--wise-danger-border)"
                              : "var(--wise-orange-border)"
                          }`,
                        }}
                      >
                        {tr(
                          `${s.inactiveDays}d without work`,
                          `${s.inactiveDays} дн. без работы`,
                        )}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 3 }}>
                      {tr("Curator:", "Куратор:")}{" "}
                      <strong>
                        {s.curatorName || tr("Unassigned", "Не назначен")}
                      </strong>
                      {s.mentorName ? (
                        <>
                          {" · "}
                          {tr("Mentor:", "Ментор:")} <strong>{s.mentorName}</strong>
                        </>
                      ) : null}
                      {" · "}
                      {s.lastActivityAt
                        ? `${tr("Last work:", "Последняя работа:")} ${formatShortDate(s.lastActivityAt, lang)}`
                        : tr("No recorded activity yet", "Активность ещё не зафиксирована")}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
                    <Link
                      href={buildRemindHref(s)}
                      className={styles.smallButton}
                      style={{
                        background: "#ea580c",
                        borderColor: "#c2410c",
                        color: "#ffffff",
                        fontWeight: 700,
                      }}
                    >
                      <BellRing size={13} />
                      {tr("Remind", "Напомнить")}
                    </Link>
                    <Link href={`/admin/students/${s.id}`} className={styles.smallButton}>
                      {tr("Profile", "Профиль")}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: 18,
          marginTop: 18,
        }}
      >
        {/* Curator Workload */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Curator Workload", "Загрузка кураторов")}</h2>
              <p>{tr("Live capacity utilization and average student progress.", "Использование квот и средний прогресс.")}</p>
            </div>
            <Link href="/admin/curators" className={styles.smallButton}>
              {tr("All curators", "Все кураторы")}
            </Link>
          </div>

          {curators.length === 0 ? (
            <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
              {tr("No active curators yet.", "Активных кураторов пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {curators.map((c) => (
                <div key={c.id} className={styles.listRow}>
                  <div>
                    <strong>{c.name}</strong>
                    <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                      {c.workload.activePrimaryCount}/{c.capacity} {tr("students", "студ.")} ·{" "}
                      {tr("Avg progress", "Ср. прогресс")}: {c.workload.averageStudentProgressPercent}%
                    </div>
                  </div>
                  <StatusBadge value={c.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Mentor Workload */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Mentor Workload", "Загрузка менторов")}</h2>
              <p>{tr("Live capacity utilization and average student progress.", "Использование квот и средний прогресс.")}</p>
            </div>
            <Link href="/admin/mentors" className={styles.smallButton}>
              {tr("All mentors", "Все менторы")}
            </Link>
          </div>

          {mentors.length === 0 ? (
            <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
              {tr("No active mentors yet.", "Активных менторов пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {mentors.map((m) => (
                <div key={m.id} className={styles.listRow}>
                  <div>
                    <Link
                      href={`/admin/mentors/${m.id}`}
                      style={{ fontWeight: 600, color: "var(--wise-accent-text)" }}
                    >
                      {m.name}
                    </Link>
                    <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                      {m.workload.activeStudentCount}/{m.capacity} {tr("students", "студ.")} ·{" "}
                      {tr("Avg progress", "Ср. прогресс")}: {m.workload.averageStudentProgressPercent}%
                    </div>
                  </div>
                  <StatusBadge value={m.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Students Requiring Attention */}
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Students Requiring Attention", "Студенты, требующие внимания")}</h2>
              <p>{tr("Unassigned or flagged students.", "Без куратора или с пометкой.")}</p>
            </div>
          </div>

          {attentionStudents.length === 0 ? (
            <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
              {tr("All active students are assigned and up to date.", "У всех активных студентов назначен куратор.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {attentionStudents.slice(0, 6).map((s) => (
                <div key={s.id} className={styles.listRow}>
                  <div>
                    <Link
                      href={`/admin/students/${s.id}`}
                      style={{ fontWeight: 600, color: "var(--wise-accent-text)" }}
                    >
                      {s.name}
                    </Link>
                    <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                      {[
                        !s.curatorId ? tr("No Primary Curator", "Нет основного куратора") : "",
                        s.attentionReason || "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  {!s.curatorId && activeCurators.length > 0 && (
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => {
                        setAssignModalStudent(s);
                        setSelectedCuratorId(activeCurators[0]?.id || "");
                      }}
                    >
                      <UserPlus size={13} />
                      {tr("Assign", "Назначить")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <MyStaffTasksWorkspace
        role="ADMIN"
        students={activeStudents}
        reloadTick={reloadTick}
        onMutated={reload}
      />

      {assignModalStudent && (
        <Modal
          title={`${tr("Assign Curator", "Назначить куратора")}: ${assignModalStudent.name}`}
          onClose={() => {
            setAssignError("");
            setAssignModalStudent(null);
          }}
        >
          <form className={styles.formStack} onSubmit={handleQuickAssign}>
            {assignError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {assignError}
              </div>
            )}
            <div className={styles.formField}>
              <label>{tr("Select Curator", "Выберите куратора")}</label>
              <WiseSelect
                value={selectedCuratorId}
                onChange={setSelectedCuratorId}
                options={activeCurators.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.workload.activePrimaryCount}/${c.capacity})`,
                }))}
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setAssignError("");
                  setAssignModalStudent(null);
                }}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={assignBusy || !selectedCuratorId}
              >
                {assignBusy ? tr("Assigning...", "Назначение...") : tr("Assign", "Назначить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
