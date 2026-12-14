"use client";

import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "./StatisticsCharts.module.css";

function MetricBar({ label, value, max, color }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={styles.barRow}>
      <div className={styles.barHead}>
        <span>{label}</span>
        <span className={styles.barValue}>{value}</span>
      </div>
      <div className={styles.barTrack}>
        <div className={styles.barFill} style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export default function StatisticsCharts({ scope, student, curator, onSelectStudent }) {
  const { tr } = useLanguage();

  if (scope === "STUDENT" && student) {
    const taskMax = Math.max(1, student.assignments.totalAssigned);

    return (
      <>
        <div className={styles.grid}>
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {tr("Task Status Distribution", "Распределение заданий по статусам")}
            </h3>
            <div className={styles.bars}>
              <MetricBar
                label={tr("Approved", "Одобрено")}
                value={student.assignments.approved}
                max={taskMax}
                color="var(--wise-success-dot)"
              />
              <MetricBar
                label={tr("Awaiting Review", "На проверке")}
                value={student.assignments.awaitingReview}
                max={taskMax}
                color="var(--wise-warning-dot)"
              />
              <MetricBar
                label={tr("Pending / In Progress", "В работе")}
                value={student.assignments.pending}
                max={taskMax}
                color="var(--wise-info-dot)"
              />
              <MetricBar
                label={tr("Requires Revision", "На доработку")}
                value={student.assignments.requiresRevision}
                max={taskMax}
                color="var(--wise-orange-dot)"
              />
              <MetricBar
                label={tr("Overdue", "Просрочено")}
                value={student.assignments.overdue}
                max={taskMax}
                color="var(--wise-danger-dot)"
              />
            </div>
          </section>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {tr("Deadlines, Applications & Learning", "Дедлайны, заявки и обучение")}
            </h3>
            <div className={styles.summaryList}>
              <div className={styles.summaryRow}>
                <span>{tr("Deadlines (Completed / Total)", "Дедлайны (Выполнено / Всего)")}</span>
                <strong>
                  {student.deadlines.completed} / {student.deadlines.total}
                </strong>
              </div>
              <div className={styles.summaryRow}>
                <span>{tr("Deadlines (Upcoming / Overdue)", "Дедлайны (Предстоит / Просроч.)")}</span>
                <strong>
                  {student.deadlines.upcoming} / {student.deadlines.overdue}
                </strong>
              </div>
              <div className={styles.summaryRow}>
                <span>{tr("University Applications", "Заявки в университеты")}</span>
                <strong>{student.applications.total}</strong>
              </div>
              <div className={styles.summaryRow}>
                <span>{tr("Submitted / Accepted", "Подано / Принято")}</span>
                <strong>
                  {student.applications.submitted} / {student.applications.accepted}
                </strong>
              </div>
              <div className={styles.summaryRow}>
                <span>{tr("Video Lessons Completed", "Видеоуроков завершено")}</span>
                <strong>
                  {student.learning.completedLessons} / {student.learning.totalLessons}
                </strong>
              </div>
              <div className={styles.summaryRow}>
                <span>{tr("Quizzes Passed / Avg Score", "Тестов пройдено / Средний балл")}</span>
                <strong>
                  {student.learning.passedQuizzes}
                  {student.learning.averageQuizScorePercent != null
                    ? ` (${student.learning.averageQuizScorePercent}%)`
                    : ""}
                </strong>
              </div>
            </div>
          </section>
        </div>

        {Array.isArray(student.testScores) && student.testScores.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {tr("Recorded Test Scores", "Результаты тестов")}
            </h3>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Test", "Тест")}</th>
                    <th>{tr("Score", "Балл")}</th>
                    <th>{tr("Test Date", "Дата")}</th>
                    <th>{tr("Verification", "Статус")}</th>
                  </tr>
                </thead>
                <tbody>
                  {student.testScores.map((t) => (
                    <tr key={t.id}>
                      <td><strong>{t.name || t.testType}</strong></td>
                      <td>{t.maxScore ? `${t.score} / ${t.maxScore}` : t.score}</td>
                      <td>{t.testDate ? new Date(t.testDate).toISOString().slice(0, 10) : "—"}</td>
                      <td>
                        <StatusBadge value={t.isVerified ? "Verified" : "Pending Verification"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </>
    );
  }

  if (scope === "CURATOR" && curator) {
    const taskMax = Math.max(1, curator.assignments.tasksAssigned);
    return (
      <div className={styles.grid}>
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>
            {tr("Workload & Review Distribution", "Нагрузка и проверки")}
          </h3>
          <div className={styles.bars}>
            <MetricBar
              label={tr("Requires Check (First Submission)", "Требует первичной проверки")}
              value={curator.assignments.requiresCheck}
              max={taskMax}
              color="var(--wise-warning-dot)"
            />
            <MetricBar
              label={tr("Total Awaiting Review", "Всего на проверке")}
              value={curator.assignments.awaitingReview}
              max={taskMax}
              color="var(--wise-info-dot)"
            />
            <MetricBar
              label={tr("Approved", "Одобрено")}
              value={curator.assignments.approved}
              max={taskMax}
              color="var(--wise-success-dot)"
            />
            <MetricBar
              label={tr("Requires Revision", "На доработку")}
              value={curator.assignments.requiresRevision}
              max={taskMax}
              color="var(--wise-orange-dot)"
            />
            <MetricBar
              label={tr("Overdue", "Просрочено")}
              value={curator.assignments.overdue}
              max={taskMax}
              color="var(--wise-danger-dot)"
            />
          </div>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>
            {tr("Assigned Student Progress", "Прогресс назначенных студентов")}
          </h3>
          {curator.studentProgressSummaries.length === 0 ? (
            <p className={styles.emptyNote}>
              {tr("No active students assigned.", "Нет назначенных активных студентов.")}
            </p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Tasks", "Задания")}</th>
                    <th>{tr("Goal Avg", "Цели")}</th>
                    <th>{tr("Overdue", "Просроч.")}</th>
                    <th>{tr("Status", "Статус")}</th>
                  </tr>
                </thead>
                <tbody>
                  {curator.studentProgressSummaries.map((st) => (
                    <tr key={st.studentId}>
                      <td>
                        {onSelectStudent ? (
                          <button
                            type="button"
                            className={styles.studentLinkBtn}
                            onClick={() =>
                              onSelectStudent({
                                id: st.studentId,
                                name: st.fullName,
                                sublabel: st.email,
                              })
                            }
                          >
                            {st.fullName}
                          </button>
                        ) : (
                          <strong>{st.fullName}</strong>
                        )}
                        <div className={styles.subEmail}>{st.email}</div>
                      </td>
                      <td>
                        {st.tasksApproved}/{st.tasksTotal}
                      </td>
                      <td>{st.goalProgressPercent}%</td>
                      <td>{st.overdueTasks}</td>
                      <td>
                        <StatusBadge
                          value={
                            st.onlineStatus === "ONLINE"
                              ? "Online"
                              : st.overdueTasks > 0
                                ? "Overdue"
                                : "Active"
                          }
                        />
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

  return null;
}
