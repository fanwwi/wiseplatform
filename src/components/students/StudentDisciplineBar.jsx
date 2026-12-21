"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, RotateCcw, XCircle } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { useLanguage } from "../../i18n/LanguageContext";
import { studentsApi } from "../../lib/services/studentsApi";

/**
 * Compact per-student Discipline & Timeliness Analytics card (TZ §6.5).
 * Driven purely by real assignment/submission/deadline history via GET /students/:id/discipline.
 */
export default function StudentDisciplineBar({ studentId }) {
  const { tr } = useLanguage();
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    studentsApi
      .getDiscipline(studentId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  if (!data) return null;

  const cards = [
    {
      label: tr("On-Time Rate", "В срок"),
      value: `${data.onTimeRatePercent ?? 100}%`,
      tone: (data.onTimeRatePercent ?? 100) >= 80 ? "var(--wise-success-text)" : "var(--wise-warning-text)",
      bg: (data.onTimeRatePercent ?? 100) >= 80 ? "var(--wise-success-bg)" : "var(--wise-warning-bg)",
      border: (data.onTimeRatePercent ?? 100) >= 80 ? "var(--wise-success-border)" : "var(--wise-warning-border)",
      icon: CheckCircle2,
    },
    {
      label: tr("On-Time / Late", "Вовремя / Опозд."),
      value: `${data.onTimeCount ?? 0} / ${data.lateCount ?? 0}`,
      tone: "var(--wise-info-text)",
      bg: "var(--wise-info-bg)",
      border: "var(--wise-info-border)",
      icon: Clock,
    },
    {
      label: tr("Current Overdue", "Текущ. просрочки"),
      value: String(data.currentOverdueCount ?? 0),
      tone: (data.currentOverdueCount ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
      bg: (data.currentOverdueCount ?? 0) > 0 ? "var(--wise-danger-bg)" : "var(--wise-surface-alt)",
      border: (data.currentOverdueCount ?? 0) > 0 ? "var(--wise-danger-border)" : "var(--wise-border)",
      icon: AlertTriangle,
    },
    {
      label: tr("Missed Deadlines", "Пропущ. дедлайны"),
      value: String(data.missedDeadlineCount ?? 0),
      tone: (data.missedDeadlineCount ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
      bg: (data.missedDeadlineCount ?? 0) > 0 ? "var(--wise-danger-bg)" : "var(--wise-surface-alt)",
      border: (data.missedDeadlineCount ?? 0) > 0 ? "var(--wise-danger-border)" : "var(--wise-border)",
      icon: AlertTriangle,
    },
    {
      label: tr("Not Accepted", "Не принято"),
      value: String(data.notAcceptedCount ?? 0),
      tone: (data.notAcceptedCount ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
      bg: (data.notAcceptedCount ?? 0) > 0 ? "var(--wise-danger-bg)" : "var(--wise-surface-alt)",
      border: (data.notAcceptedCount ?? 0) > 0 ? "var(--wise-danger-border)" : "var(--wise-border)",
      icon: XCircle,
    },
    {
      label: tr("Reschedules", "Переносы"),
      value: String(data.rescheduleCount ?? 0),
      tone: "var(--wise-purple-text)",
      bg: "var(--wise-purple-bg)",
      border: "var(--wise-purple-border)",
      icon: RefreshCw,
    },
    {
      label: tr("Revisions / Avg Tries", "Доработки / Попыт."),
      value: `${data.revisionCount ?? 0} / ${data.averageAttemptsToApproval ?? 0}`,
      tone: "var(--wise-success-text)",
      bg: "var(--wise-surface-alt)",
      border: "var(--wise-border)",
      icon: RotateCcw,
    },
  ];

  return (
    <section className={styles.panel} style={{ marginBottom: 18 }}>
      <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, color: "var(--wise-navy)" }}>
            {tr("Discipline & Timeliness Analytics", "Аналитика дисциплины и сроков")}
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
            {tr(
              `Calculated from ${data.totalWithDeadlines ?? 0} assignments${data.averageDelayDays > 0 ? ` · Avg delay: ${data.averageDelayDays}d` : ""}`,
              `Рассчитано по ${data.totalWithDeadlines ?? 0} заданиям${data.averageDelayDays > 0 ? ` · Ср. опоздание: ${data.averageDelayDays} дн.` : ""}`,
            )}
          </p>
        </div>
        {data.repeatedMissedDeadlines && (
          <span className={`${styles.badge} ${styles.badgeDanger}`}>
            <AlertTriangle size={12} />
            {tr("Repeated Missed Deadlines", "Повторные пропуски сроков")}
          </span>
        )}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 10,
        }}
      >
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              style={{
                padding: "10px 12px",
                borderRadius: 12,
                background: c.bg,
                border: `1px solid ${c.border}`,
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11.5,
                  color: "var(--wise-text-secondary)",
                  fontWeight: 600,
                }}
              >
                <Icon size={13} color={c.tone} />
                {c.label}
              </span>
              <strong style={{ fontSize: 17, color: c.tone }}>{c.value}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}
