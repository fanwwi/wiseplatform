"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { useLanguage } from "../../i18n/LanguageContext";

/**
 * Computes assignment overview stats on the fly if backend `assignmentOverview`
 * wasn't supplied, ensuring consistent Curator / Mentor / Overall metrics everywhere.
 */
export function computeAssignmentOverviewFromList(assignments = []) {
  const makeBucket = () => ({
    total: 0,
    pending: 0,
    underReview: 0,
    revisionRequired: 0,
    accepted: 0,
    notAccepted: 0,
    overdue: 0,
    missedDeadlines: 0,
  });

  const curator = makeBucket();
  const mentor = makeBucket();
  const admin = makeBucket();
  const overall = {
    total: 0,
    accepted: 0,
    pending: 0,
    underReview: 0,
    revisionRequired: 0,
    overdue: 0,
    notAccepted: 0,
    missedDeadlines: 0,
    repeatedMissedDeadlines: false,
  };

  for (const a of assignments) {
    const role = String(a.creatorRole || a.ownerRole || a.assignedByRole || "ADMIN").toUpperCase();
    const bucket =
      role === "CURATOR" ? curator : role === "MENTOR" ? mentor : admin;
    const rawStatus = a.rawStatus || a.status;
    const isOverdue = Boolean(a.isOverdue);
    const missed = Math.max(Number(a.missedDeadlineCount ?? 0), isOverdue ? 1 : 0);

    bucket.total += 1;
    overall.total += 1;
    if (isOverdue) {
      bucket.overdue += 1;
      overall.overdue += 1;
    }
    bucket.missedDeadlines += missed;
    overall.missedDeadlines += missed;

    if (rawStatus === "APPROVED" || rawStatus === "Approved") {
      bucket.accepted += 1;
      overall.accepted += 1;
    } else if (rawStatus === "NOT_ACCEPTED" || rawStatus === "Not Accepted") {
      bucket.notAccepted += 1;
      overall.notAccepted += 1;
    } else if (rawStatus === "REVISION_REQUIRED" || rawStatus === "Revision Required") {
      bucket.revisionRequired += 1;
      overall.revisionRequired += 1;
    } else if (
      ["REQUIRES_CHECK", "SUBMITTED", "UNDER_REVIEW", "Requires Check", "Submitted", "Under Review"].includes(
        rawStatus,
      )
    ) {
      bucket.underReview += 1;
      overall.underReview += 1;
    } else {
      bucket.pending += 1;
      overall.pending += 1;
    }
  }

  overall.repeatedMissedDeadlines =
    overall.missedDeadlines >= 2 || overall.overdue >= 2;

  return { curator, mentor, admin, overall };
}

/**
 * Unified Student Assignment Overview section (§7):
 * Displays separate Curator stats, Mentor stats, and Overall student homework status,
 * including explicit Repeated Missed Deadlines alert banner when triggered.
 */
export default function StudentAssignmentOverviewCard({
  overview,
  assignments = [],
  curatorName = "",
  mentorName = "",
  onSelectTab,
}) {
  const { tr } = useLanguage();
  const data = overview || computeAssignmentOverviewFromList(assignments);
  const { curator, mentor, overall } = data;

  const renderRoleStats = ({
    title,
    personName,
    stats,
    tabKey,
    Icon,
    accentBg,
    accentBorder,
    accentColor,
  }) => {
    const pendingTotal =
      (stats.pending ?? 0) + (stats.underReview ?? 0) + (stats.revisionRequired ?? 0);
    return (
      <div
        style={{
          border: `1px solid ${accentBorder}`,
          borderRadius: 12,
          padding: 14,
          background: accentBg,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Icon size={16} color={accentColor} />
            <div>
              <strong style={{ fontSize: 13.5, color: "var(--wise-navy)" }}>{title}</strong>
              {personName && (
                <div style={{ fontSize: 11.5, color: "var(--wise-text-secondary)" }}>
                  {personName}
                </div>
              )}
            </div>
          </div>
          {onSelectTab && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => onSelectTab(tabKey)}
            >
              {tr("Filter", "Открыть")}
            </button>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, minmax(56px, 1fr))",
            gap: 8,
            textAlign: "center",
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: "var(--wise-muted)" }}>{tr("Total", "Всего")}</div>
            <strong style={{ fontSize: 16, color: "var(--wise-navy)" }}>{stats.total ?? 0}</strong>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--wise-muted)" }}>{tr("Pending", "В работе")}</div>
            <strong style={{ fontSize: 16, color: "var(--wise-info-text)" }}>{pendingTotal}</strong>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--wise-muted)" }}>{tr("Accepted", "Принято")}</div>
            <strong style={{ fontSize: 16, color: "var(--wise-success-text)" }}>{stats.accepted ?? 0}</strong>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--wise-muted)" }}>{tr("Rejected", "Не прин.")}</div>
            <strong
              style={{
                fontSize: 16,
                color: (stats.notAccepted ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
              }}
            >
              {stats.notAccepted ?? 0}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--wise-muted)" }}>{tr("Overdue", "Просроч.")}</div>
            <strong
              style={{
                fontSize: 16,
                color: (stats.overdue ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
              }}
            >
              {stats.overdue ?? 0}
            </strong>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className={styles.panel} style={{ marginBottom: 16 }}>
      <div className={styles.panelHeader} style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <ClipboardList size={18} />
            {tr("Unified Assignment Overview", "Общая сводка по заданиям")}
          </h2>
          <p>
            {tr(
              "Separate statistics for Curator-owned and Mentor-owned homework alongside overall status.",
              "Раздельная статистика по заданиям куратора и ментора, а также общий итог по студенту.",
            )}
          </p>
        </div>
      </div>

      {overall.repeatedMissedDeadlines && (
        <div
          role="alert"
          style={{
            marginBottom: 12,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontWeight: 500,
          }}
        >
          <AlertTriangle size={16} />
          <span>
            {tr(
              `Repeated missed deadlines detected (${overall.missedDeadlines} missed deadline(s), ${overall.overdue} currently overdue). Responsible reviewers can record a Not Accepted decision with reason if required.`,
              `Зафиксированы повторные пропуски дедлайнов (пропущено: ${overall.missedDeadlines}, просрочено сейчас: ${overall.overdue}). Ответственный проверяющий может вынести решение «Не принято» с указанием причины.`,
            )}
          </span>
        </div>
      )}

      {/* Overall Student Homework Status Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))",
          gap: 10,
          marginBottom: 14,
        }}
      >
        {[
          { label: tr("Total", "Всего"), value: overall.total ?? 0, color: "var(--wise-navy)" },
          {
            label: tr("Accepted", "Принято"),
            value: overall.accepted ?? 0,
            color: "var(--wise-success-text)",
            icon: CheckCircle2,
          },
          { label: tr("Pending", "В работе"), value: overall.pending ?? 0, color: "var(--wise-info-text)" },
          { label: tr("Under Review", "На проверке"), value: overall.underReview ?? 0, color: "var(--wise-warning-text)" },
          { label: tr("Revision Req.", "На доработку"), value: overall.revisionRequired ?? 0, color: "var(--wise-warning-text)" },
          {
            label: tr("Overdue", "Просрочено"),
            value: overall.overdue ?? 0,
            color: (overall.overdue ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
            icon: AlertTriangle,
          },
          {
            label: tr("Not Accepted", "Не принято"),
            value: overall.notAccepted ?? 0,
            color: (overall.notAccepted ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
            icon: XCircle,
          },
          {
            label: tr("Missed Deadlines", "Пропущено сроков"),
            value: overall.missedDeadlines ?? 0,
            color: (overall.missedDeadlines ?? 0) > 0 ? "var(--wise-danger-text)" : "var(--wise-text)",
          },
        ].map((metric) => (
          <div
            key={metric.label}
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-surface-alt)",
              border: "1px solid var(--wise-border)",
            }}
          >
            <div style={{ fontSize: 11, color: "var(--wise-muted)", fontWeight: 600 }}>
              {metric.label}
            </div>
            <strong style={{ fontSize: 18, color: metric.color }}>{metric.value}</strong>
          </div>
        ))}
      </div>

      {/* Separate Curator vs Mentor Breakdown */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
          gap: 12,
        }}
      >
        {renderRoleStats({
          title: tr("Curator Assignments", "Задания куратора"),
          personName: curatorName,
          stats: curator,
          tabKey: "CURATOR",
          Icon: UserCheck,
          accentBg: "var(--wise-info-bg)",
          accentBorder: "var(--wise-info-border)",
          accentColor: "var(--wise-info-text)",
        })}
        {renderRoleStats({
          title: tr("Mentor Assignments", "Задания ментора"),
          personName: mentorName,
          stats: mentor,
          tabKey: "MENTOR",
          Icon: Sparkles,
          accentBg: "var(--wise-purple-bg)",
          accentBorder: "var(--wise-purple-border)",
          accentColor: "var(--wise-purple-text)",
        })}
      </div>
    </section>
  );
}
