"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, RotateCcw } from "lucide-react";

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
      tone: (data.onTimeRatePercent ?? 100) >= 80 ? "#065f46" : "#b45309",
      bg: (data.onTimeRatePercent ?? 100) >= 80 ? "#ecfdf5" : "#fffbeb",
      icon: CheckCircle2,
    },
    {
      label: tr("On-Time / Late", "Вовремя / Опозд."),
      value: `${data.onTimeCount ?? 0} / ${data.lateCount ?? 0}`,
      tone: "#1d4ed8",
      bg: "#eff6ff",
      icon: Clock,
    },
    {
      label: tr("Current Overdue", "Текущ. просрочки"),
      value: String(data.currentOverdueCount ?? 0),
      tone: (data.currentOverdueCount ?? 0) > 0 ? "#b91c1c" : "#334155",
      bg: (data.currentOverdueCount ?? 0) > 0 ? "#fef2f2" : "#f8fafc",
      icon: AlertTriangle,
    },
    {
      label: tr("Reschedules", "Переносы"),
      value: String(data.rescheduleCount ?? 0),
      tone: "#6d28d9",
      bg: "#f5f3ff",
      icon: RefreshCw,
    },
    {
      label: tr("Revisions / Avg Tries", "Доработки / Попыт."),
      value: `${data.revisionCount ?? 0} / ${data.averageAttemptsToApproval ?? 0}`,
      tone: "#0f766e",
      bg: "#f0fdfa",
      icon: RotateCcw,
    },
  ];

  return (
    <section className={styles.panel} style={{ marginBottom: 18 }}>
      <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, color: "#172b4d" }}>
            {tr("Discipline & Timeliness Analytics", "Аналитика дисциплины и сроков")}
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "#64748b" }}>
            {tr(
              `Calculated from ${data.totalWithDeadlines ?? 0} assignments${data.averageDelayDays > 0 ? ` · Avg delay: ${data.averageDelayDays}d` : ""}`,
              `Рассчитано по ${data.totalWithDeadlines ?? 0} заданиям${data.averageDelayDays > 0 ? ` · Ср. опоздание: ${data.averageDelayDays} дн.` : ""}`,
            )}
          </p>
        </div>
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
                border: "1px solid #e2e8f0",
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
                  color: "#475569",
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
