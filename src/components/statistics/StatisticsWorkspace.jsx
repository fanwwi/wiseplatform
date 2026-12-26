"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, UserCheck, Users } from "lucide-react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatDateTime } from "../../lib/formatters";
import { statisticsApi } from "../../lib/services/statisticsApi";
import CuratorSelector from "./components/CuratorSelector/CuratorSelector";
import MentorSelector from "./components/MentorSelector/MentorSelector";
import StatisticsCharts from "./components/StatisticsCharts/StatisticsCharts";
import StatisticsExport from "./components/StatisticsExport/StatisticsExport";
import StatisticsOverview from "./components/StatisticsOverview/StatisticsOverview";
import StudentSelector from "./components/StudentSelector/StudentSelector";
import styles from "./StatisticsWorkspace.module.css";

/**
 * Role-based Individual Statistics & Executive PDF Reporting Workspace.
 * - ADMIN: Select one individual Student OR one individual Curator (searchable, paginated backend queries).
 * - CURATOR: View own workload summary OR select one assigned Student for an individual report.
 * - STUDENT: View personal progress statistics & export personal PDF.
 */
export default function StatisticsWorkspace({ role = "STUDENT" }) {
  const { tr, lang } = useLanguage();
  const { user } = useAuth();

  const isAdmin = role === "ADMIN";
  const isMentor = role === "MENTOR";
  const isCurator = role === "CURATOR" || isMentor;
  const isStudent = role === "STUDENT";

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [selectedCurator, setSelectedCurator] = useState(null);
  const [selectedMentor, setSelectedMentor] = useState(null);
  const [curatorViewMode, setCuratorViewMode] = useState("workload"); // "workload" | "student"

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(!isAdmin);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const hasTarget = isStudent
    ? true
    : isCurator
      ? curatorViewMode === "workload" || Boolean(selectedStudent)
      : Boolean(selectedStudent || selectedCurator || selectedMentor);

  const buildQueryParams = useCallback(() => {
    const params = {};
    if (fromDate) params.from = new Date(`${fromDate}T00:00:00Z`).toISOString();
    if (toDate) params.to = new Date(`${toDate}T23:59:59Z`).toISOString();
    if (isAdmin) {
      if (selectedStudent?.id) params.studentId = selectedStudent.id;
      else if (selectedCurator?.id) params.curatorId = selectedCurator.id;
      else if (selectedMentor?.id) params.mentorId = selectedMentor.id;
    } else if (isCurator && curatorViewMode === "student" && selectedStudent?.id) {
      params.studentId = selectedStudent.id;
    }
    return params;
  }, [curatorViewMode, fromDate, isAdmin, isCurator, selectedCurator, selectedMentor, selectedStudent, toDate]);

  const statsReqRef = useRef(0);

  const fetchStats = useCallback(async () => {
    const reqId = ++statsReqRef.current;
    if (!hasTarget) {
      setStats(null);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    try {
      const data = await statisticsApi.get(buildQueryParams());
      if (statsReqRef.current !== reqId) return;
      setStats(data);
      setError("");
    } catch (err) {
      if (statsReqRef.current !== reqId) return;
      setError(
        err?.message || tr("Failed to load statistics.", "Не удалось загрузить статистику."),
      );
      setStats(null);
    } finally {
      if (statsReqRef.current === reqId) setLoading(false);
    }
  }, [buildQueryParams, hasTarget, tr]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (active) await fetchStats();
    }
    void init();
    return () => {
      active = false;
    };
  }, [fetchStats]);

  const handleExportPdf = async () => {
    if (!hasTarget) return;
    setExporting(true);
    setError("");
    try {
      await statisticsApi.downloadPdf(buildQueryParams());
    } catch (err) {
      setError(
        err?.message || tr("Failed to export PDF report.", "Ошибка экспорта PDF-отчёта."),
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSelectStudentFromTable = (studentItem) => {
    if (isCurator) {
      setCuratorViewMode("student");
      setSelectedStudent(studentItem);
    } else if (isAdmin) {
      setSelectedCurator(null);
      setSelectedMentor(null);
      setSelectedStudent(studentItem);
    }
  };

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>
            {isAdmin
              ? tr("Individual Statistics", "Индивидуальная статистика")
              : isMentor
                ? tr("Mentor & Student Statistics", "Статистика ментора и студентов")
                : isCurator
                  ? tr("Curator & Student Statistics", "Статистика куратора и студентов")
                  : tr("My Progress Statistics", "Моя статистика")}
          </h1>
          <p className={styles.subtitle}>
            {isAdmin
              ? tr(
                  "Select a student or curator to inspect real-time metrics and export an individual PDF report.",
                  "Выберите студента или куратора для просмотра показателей и экспорта индивидуального PDF-отчёта.",
                )
              : isCurator
                ? tr(
                    "Track your caseload summary or inspect individual progress reports for your assigned students.",
                    "Отслеживайте общую нагрузку или открывайте подробный отчёт по каждому назначенному студенту.",
                  )
                : tr(
                    "Your tasks, goals, milestones, meetings, deadlines, and learning progress in real time.",
                    "Ваши задания, цели, этапы, встречи, дедлайны и прогресс по видеоурокам в реальном времени.",
                  )}
          </p>
        </div>

        <StatisticsExport
          fromDate={fromDate}
          toDate={toDate}
          onFromDateChange={setFromDate}
          onToDateChange={setToDate}
          onRefresh={fetchStats}
          onExportPdf={handleExportPdf}
          loading={loading}
          exporting={exporting}
          canExport={hasTarget && Boolean(stats)}
        />
      </header>

      {isAdmin && (
        <section className={styles.selectorPanel} aria-label="Report subject selection">
          <StudentSelector
            role="ADMIN"
            selected={selectedStudent}
            onSelect={(stu) => {
              setSelectedCurator(null);
              setSelectedMentor(null);
              setSelectedStudent(stu);
            }}
            onClear={() => setSelectedStudent(null)}
          />
          <CuratorSelector
            selected={selectedCurator}
            onSelect={(cur) => {
              setSelectedStudent(null);
              setSelectedMentor(null);
              setSelectedCurator(cur);
            }}
            onClear={() => setSelectedCurator(null)}
          />
          <MentorSelector
            selected={selectedMentor}
            onSelect={(men) => {
              setSelectedStudent(null);
              setSelectedCurator(null);
              setSelectedMentor(men);
            }}
            onClear={() => setSelectedMentor(null)}
          />
        </section>
      )}

      {isCurator && (
        <div className={styles.modeTabs}>
          <button
            type="button"
            className={`${styles.modeTab} ${curatorViewMode === "workload" ? styles.modeTabActive : ""}`}
            onClick={() => {
              setCuratorViewMode("workload");
              setSelectedStudent(null);
            }}
          >
            <UserCheck size={14} /> {tr("My Workload Summary", "Моя нагрузка")}
          </button>
          <button
            type="button"
            className={`${styles.modeTab} ${curatorViewMode === "student" ? styles.modeTabActive : ""}`}
            onClick={() => setCuratorViewMode("student")}
          >
            <Users size={14} /> {tr("Individual Student Report", "Отчёт по студенту")}
          </button>
        </div>
      )}

      {isCurator && curatorViewMode === "student" && (
        <section className={styles.selectorPanel}>
          <StudentSelector
            role={role}
            selected={selectedStudent}
            onSelect={(stu) => setSelectedStudent(stu)}
            onClear={() => setSelectedStudent(null)}
          />
        </section>
      )}

      {error && <div className={styles.errorBanner}>{error}</div>}

      {!hasTarget ? (
        <div className={styles.emptyPrompt}>
          <BarChart3 size={30} className={styles.emptyIcon} />
          <h2 className={styles.emptyTitle}>
            {isAdmin
              ? tr("Select a student or curator to view statistics", "Выберите студента или куратора")
              : tr("Select one of your assigned students", "Выберите одного из ваших студентов")}
          </h2>
          <p className={styles.emptyDesc}>
            {isAdmin
              ? tr(
                  "Use the searchable selectors above to load an individual student progress report or curator workload report.",
                  "Используйте поиск выше, чтобы открыть подробную статистику конкретного студента или куратора.",
                )
              : tr(
                  "Search your assigned students above to inspect their individual progress and download a PDF report.",
                  "Найдите назначенного студента выше, чтобы посмотреть его прогресс и скачать PDF-отчёт.",
                )}
          </p>
        </div>
      ) : loading && !stats ? (
        <div className={styles.emptyPrompt}>
          <BarChart3 size={28} className={styles.emptyIcon} />
          <p className={styles.emptyDesc}>
            {tr("Calculating live statistics...", "Расчёт актуальной статистики...")}
          </p>
        </div>
      ) : stats ? (
        <>
          <StatisticsOverview
            scope={stats.scope || (stats.student ? "STUDENT" : stats.mentor ? "MENTOR" : "CURATOR")}
            role={stats.scope === "MENTOR" ? "MENTOR" : role}
            student={stats.student}
            curator={stats.curator}
            mentor={stats.mentor}
          />
          <StatisticsCharts
            scope={stats.scope || (stats.student ? "STUDENT" : stats.mentor ? "MENTOR" : "CURATOR")}
            student={stats.student}
            curator={stats.curator}
            mentor={stats.mentor}
            onSelectStudent={
              isAdmin || isCurator ? handleSelectStudentFromTable : undefined
            }
          />
          <div className={styles.footerMeta}>
            {tr("Reporting period:", "Период:")} {stats.periodLabel} ·{" "}
            {tr("Updated:", "Обновлено:")} {formatDateTime(stats.generatedAt, lang)}
          </div>
        </>
      ) : null}
    </div>
  );
}
