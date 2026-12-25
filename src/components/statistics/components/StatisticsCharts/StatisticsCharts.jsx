"use client";

import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import CreatorRoleBadge from "../../../common/CreatorRoleBadge";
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

export default function StatisticsCharts({ scope, student, curator, mentor, onSelectStudent }) {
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
              <MetricBar
                label={tr("Not Accepted", "Не принято")}
                value={student.assignments.notAccepted ?? 0}
                max={taskMax}
                color="var(--wise-danger-text)"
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

        {student.assignments.byRole && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {tr("Curator vs Mentor Assignment Statistics", "Статистика заданий: куратор и ментор")}
            </h3>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Role", "Роль")}</th>
                    <th>{tr("Total", "Всего")}</th>
                    <th>{tr("Pending / Review", "В работе / Проверка")}</th>
                    <th>{tr("Accepted", "Принято")}</th>
                    <th>{tr("Not Accepted", "Не принято")}</th>
                    <th>{tr("Overdue / Missed", "Просроч. / Пропущ.")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>{tr("Curator", "Куратор")}</strong>
                      {student.profile?.primaryCuratorName ? ` — ${student.profile.primaryCuratorName}` : ""}
                    </td>
                    <td>{student.assignments.byRole.curator?.total ?? 0}</td>
                    <td>
                      {(student.assignments.byRole.curator?.pending ?? 0) +
                        (student.assignments.byRole.curator?.underReview ?? 0) +
                        (student.assignments.byRole.curator?.revisionRequired ?? 0)}
                    </td>
                    <td>{student.assignments.byRole.curator?.accepted ?? 0}</td>
                    <td>{student.assignments.byRole.curator?.notAccepted ?? 0}</td>
                    <td>
                      {student.assignments.byRole.curator?.overdue ?? 0} /{" "}
                      {student.assignments.byRole.curator?.missedDeadlines ?? 0}
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>{tr("Mentor", "Ментор")}</strong>
                      {student.profile?.assignedMentorName ? ` — ${student.profile.assignedMentorName}` : ""}
                    </td>
                    <td>{student.assignments.byRole.mentor?.total ?? 0}</td>
                    <td>
                      {(student.assignments.byRole.mentor?.pending ?? 0) +
                        (student.assignments.byRole.mentor?.underReview ?? 0) +
                        (student.assignments.byRole.mentor?.revisionRequired ?? 0)}
                    </td>
                    <td>{student.assignments.byRole.mentor?.accepted ?? 0}</td>
                    <td>{student.assignments.byRole.mentor?.notAccepted ?? 0}</td>
                    <td>
                      {student.assignments.byRole.mentor?.overdue ?? 0} /{" "}
                      {student.assignments.byRole.mentor?.missedDeadlines ?? 0}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {Array.isArray(student.assignmentDetails) && student.assignmentDetails.length > 0 && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {tr("Assignment Ownership & Review Breakdown", "Задания: авторы, проверяющие и статусы")}
            </h3>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Assignment", "Задание")}</th>
                    <th>{tr("Creator", "Автор")}</th>
                    <th>{tr("Reviewer", "Проверяющий")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th>{tr("Submissions / Missed", "Попытки / Пропуски")}</th>
                    <th>{tr("Rejection / Notes", "Причина / Заметка")}</th>
                  </tr>
                </thead>
                <tbody>
                  {student.assignmentDetails.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.title}</strong></td>
                      <td>
                        <CreatorRoleBadge role={item.creatorRole} name={item.creatorName} compact />
                      </td>
                      <td>
                        <CreatorRoleBadge
                          role={item.latestReviewerRole || item.responsibleReviewerRole}
                          name={item.latestReviewerName || item.responsibleReviewerName}
                          compact
                        />
                      </td>
                      <td>
                        <StatusBadge
                          value={
                            item.status === "APPROVED"
                              ? "Approved"
                              : item.status === "NOT_ACCEPTED"
                                ? "Not Accepted"
                                : item.status === "REVISION_REQUIRED"
                                  ? "Revision Required"
                                  : item.status === "OVERDUE"
                                    ? "Overdue"
                                    : item.status
                          }
                        />
                      </td>
                      <td>
                        {item.submissionCount} / {item.missedDeadlineCount ?? 0}
                      </td>
                      <td>{item.rejectionReason || item.latestFeedback || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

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

  const staffStats = scope === "MENTOR" ? (mentor || curator) : curator;
  if ((scope === "CURATOR" || scope === "MENTOR") && staffStats) {
    const taskMax = Math.max(1, staffStats.assignments.tasksAssigned);
    return (
      <div className={styles.grid}>
        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>
            {tr("Workload & Review Distribution", "Нагрузка и проверки")}
          </h3>
          <div className={styles.bars}>
            <MetricBar
              label={tr("Requires Check (First Submission)", "Требует первичной проверки")}
              value={staffStats.assignments.requiresCheck}
              max={taskMax}
              color="var(--wise-warning-dot)"
            />
            <MetricBar
              label={tr("Total Awaiting Review", "Всего на проверке")}
              value={staffStats.assignments.awaitingReview}
              max={taskMax}
              color="var(--wise-info-dot)"
            />
            <MetricBar
              label={tr("Accepted", "Принято")}
              value={staffStats.assignments.approved}
              max={taskMax}
              color="var(--wise-success-dot)"
            />
            <MetricBar
              label={tr("Requires Revision", "На доработку")}
              value={staffStats.assignments.requiresRevision}
              max={taskMax}
              color="var(--wise-orange-dot)"
            />
            <MetricBar
              label={tr("Overdue", "Просрочено")}
              value={staffStats.assignments.overdue}
              max={taskMax}
              color="var(--wise-danger-dot)"
            />
            <MetricBar
              label={tr("Not Accepted", "Не принято")}
              value={staffStats.assignments.notAccepted ?? 0}
              max={taskMax}
              color="var(--wise-danger-text)"
            />
          </div>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>
            {tr("Assigned Student Progress", "Прогресс назначенных студентов")}
          </h3>
          {staffStats.studentProgressSummaries.length === 0 ? (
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
                  {staffStats.studentProgressSummaries.map((st) => (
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
