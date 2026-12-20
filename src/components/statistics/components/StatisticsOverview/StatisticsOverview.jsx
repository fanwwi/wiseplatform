"use client";

import { Calendar, GraduationCap, Mail, UserCheck } from "lucide-react";
import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "./StatisticsOverview.module.css";

function fmtDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export default function StatisticsOverview({ scope, role, student, curator }) {
  const { tr } = useLanguage();

  if (scope === "STUDENT" && student) {
    const p = student.profile;
    const dateRange =
      p?.programStartDate || p?.programEndDate
        ? `${fmtDate(p.programStartDate) || "—"} → ${fmtDate(p.programEndDate) || "—"}`
        : null;

    const kpis = [
      {
        label: tr("Total Tasks", "Всего заданий"),
        value: student.assignments.totalAssigned,
        sub: `${student.assignments.completionRatePercent}% ${tr("approved", "одобрено")}`,
      },
      {
        label: tr("Approved Tasks", "Одобрено"),
        value: student.assignments.approved,
        sub: `${student.assignments.awaitingReview} ${tr("awaiting review", "на проверке")}`,
        tone: styles.toneGreen,
      },
      {
        label: tr("Pending / Revision", "В работе / Доработка"),
        value: `${student.assignments.pending} / ${student.assignments.requiresRevision}`,
        sub: `${student.assignments.overdue} ${tr("overdue", "просрочено")}`,
        tone: student.assignments.overdue > 0 ? styles.toneRed : styles.toneAmber,
      },
      {
        label: tr("Goals & Milestones", "Цели и этапы"),
        value: `${student.goalsAndMilestones.averageGoalProgressPercent}%`,
        sub: `${student.goalsAndMilestones.completedMilestones}/${student.goalsAndMilestones.totalMilestones} ${tr("milestones", "этапов")}`,
        tone: styles.tonePurple,
      },
      {
        label: tr("Meetings", "Встречи"),
        value: `${student.meetings.completed} / ${student.meetings.upcoming}`,
        sub: `${tr("attended / upcoming", "проведено / предстоит")} · ${student.meetings.cancelled} ${tr("cancelled", "отм.")}`,
        tone: styles.toneTeal,
      },
      {
        label: tr("Learning Library", "Видеоуроки"),
        value: `${student.learning.completedLessons}/${student.learning.totalLessons}`,
        sub:
          student.learning.averageQuizScorePercent != null
            ? `${student.learning.passedQuizzes} ${tr("quizzes passed", "тестов")} · ${student.learning.averageQuizScorePercent}% ${tr("avg", "средн.")}`
            : `${student.learning.passedQuizzes} ${tr("quizzes passed", "тестов пройдено")}`,
        tone: styles.toneBlue,
      },
    ];

    return (
      <div className={styles.container}>
        {p && (
          <div className={styles.subjectBanner}>
            <div className={styles.subjectMain}>
              <div className={styles.subjectTitleRow}>
                <h2 className={styles.subjectName}>{p.fullName}</h2>
                {p.status && <StatusBadge value={p.status === "ACTIVE" ? "Active" : p.status} />}
                {p.admissionCycleName && (
                  <StatusBadge value={p.admissionCycleName} />
                )}
              </div>
              <div className={styles.metaRow}>
                {p.email && (
                  <span className={styles.metaItem}>
                    <Mail size={13} /> {p.email}
                  </span>
                )}
                {p.primaryCuratorName && (
                  <span className={styles.metaItem}>
                    <UserCheck size={13} /> {tr("Curator:", "Куратор:")} {p.primaryCuratorName}
                  </span>
                )}
                {(p.targetCountry || p.major) && (
                  <span className={styles.metaItem}>
                    <GraduationCap size={13} /> {[p.major, p.targetCountry].filter(Boolean).join(" · ")}
                  </span>
                )}
                {dateRange && (
                  <span className={styles.metaItem}>
                    <Calendar size={13} /> {tr("Program:", "Период:")} {dateRange}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className={styles.kpiRail}>
          {kpis.map((k) => (
            <div key={k.label} className={styles.kpiCell}>
              <span className={styles.kpiLabel}>{k.label}</span>
              <span className={`${styles.kpiValue} ${k.tone || ""}`}>{k.value}</span>
              <span className={styles.kpiSub}>{k.sub}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (scope === "CURATOR" && curator) {
    const p = curator.profile;
    const kpis = [
      {
        label: tr("Assigned Students", "Студенты"),
        value: curator.students.totalAssigned,
        sub: `${curator.students.onlineStudents} ${tr("online", "в сети")}`,
        tone: styles.toneBlue,
      },
      {
        label: tr("Active / Inactive (3d+)", "Активные / Неакт."),
        value: `${curator.students.activeStudents} / ${curator.students.inactiveStudents}`,
        sub:
          role === "MENTOR"
            ? tr("based on mentor workflow", "по рабочей активности")
            : tr("based on curator workflow", "по рабочей активности"),
        tone: curator.students.inactiveStudents > 0 ? styles.toneOrange : styles.toneGreen,
      },
      {
        label: tr("Awaiting Review", "Ожидают проверки"),
        value: curator.assignments.awaitingReview,
        sub: `${curator.assignments.requiresCheck} ${tr("requires initial check", "требуют проверки")}`,
        tone: styles.toneAmber,
      },
      {
        label: tr("Approved Tasks", "Одобрено заданий"),
        value: curator.assignments.approved,
        sub: `${curator.assignments.tasksAssigned} ${tr("total assigned", "всего выдано")}`,
        tone: styles.toneGreen,
      },
      {
        label: tr("Revision / Overdue", "Доработка / Просроч."),
        value: `${curator.assignments.requiresRevision} / ${curator.assignments.overdue}`,
        sub:
          role === "MENTOR"
            ? tr("needs mentor follow-up", "требует внимания")
            : tr("needs curator follow-up", "требует внимания"),
        tone: curator.assignments.overdue > 0 ? styles.toneRed : styles.toneOrange,
      },
      {
        label: tr("Meetings (Done / Next)", "Встречи (Пров. / След.)"),
        value: `${curator.meetings.completed} / ${curator.meetings.upcoming}`,
        sub: `${curator.meetings.cancelled} ${tr("cancelled", "отменено")}`,
        tone: styles.toneTeal,
      },
    ];

    return (
      <div className={styles.container}>
        {p && (
          <div className={styles.subjectBanner}>
            <div className={styles.subjectMain}>
              <div className={styles.subjectTitleRow}>
                <h2 className={styles.subjectName}>{p.fullName}</h2>
                {p.status && (
                  <StatusBadge
                    value={
                      p.status === "ACTIVE"
                        ? "Active"
                        : p.status === "PENDING"
                          ? "Pending"
                          : "Inactive"
                    }
                  />
                )}
              </div>
              <div className={styles.metaRow}>
                {p.email && (
                  <span className={styles.metaItem}>
                    <Mail size={13} /> {p.email}
                  </span>
                )}
                {p.capacity != null && (
                  <span className={styles.metaItem}>
                    {tr("Capacity:", "Квота:")} {curator.students.totalAssigned}/{p.capacity}
                  </span>
                )}
                {(p.specialization || p.region) && (
                  <span className={styles.metaItem}>
                    {[p.specialization, p.region].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className={styles.kpiRail}>
          {kpis.map((k) => (
            <div key={k.label} className={styles.kpiCell}>
              <span className={styles.kpiLabel}>{k.label}</span>
              <span className={`${styles.kpiValue} ${k.tone || ""}`}>{k.value}</span>
              <span className={styles.kpiSub}>{k.sub}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
