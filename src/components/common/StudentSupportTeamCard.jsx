"use client";

import Link from "next/link";
import {
  Briefcase,
  Calendar,
  CalendarClock,
  ClipboardList,
  Mail,
  MapPin,
  MessageSquareText,
  Phone,
  Sparkles,
  UserCheck,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { StatusBadge } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";

/**
 * Independent two-person Support Team section for every Student Profile:
 * displays the student's assigned Curator and assigned Mentor as two completely
 * separate professionals with distinct roles, profile info, permitted contacts,
 * assignment status, and role-specific activity counts.
 */
export default function StudentSupportTeamCard({
  student,
  viewerRole = "STUDENT",
  assignmentOverview = null,
}) {
  const { tr } = useLanguage();
  if (!student) return null;

  const curator = student.primaryCurator || null;
  const mentor = student.assignedMentor || null;
  const overview = assignmentOverview || student.assignmentOverview || null;
  const curatorStats = overview?.curator || null;
  const mentorStats = overview?.mentor || null;
  const isAdmin = viewerRole === "ADMIN";
  const isStudentViewer = viewerRole === "STUDENT";

  const renderCard = ({
    roleKey,
    title,
    subtitle,
    personName,
    personInitials,
    email,
    phone,
    specialization,
    region,
    status,
    bio,
    assignedAt,
    profileHref,
    stats,
    accentBg,
    accentBorder,
    accentColor,
    Icon,
    responsibilities,
  }) => {
    const isAssigned = Boolean(personName);
    return (
      <div
        key={roleKey}
        style={{
          border: `1px solid ${isAssigned ? accentBorder : "var(--wise-border)"}`,
          borderRadius: 14,
          padding: 16,
          background: isAssigned ? accentBg : "var(--wise-surface-alt)",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: isAssigned ? accentColor : "var(--wise-neutral-bg)",
                color: isAssigned ? "#fff" : "var(--wise-muted)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: 14,
                flexShrink: 0,
              }}
            >
              {isAssigned ? personInitials : <Icon size={18} />}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    color: accentColor,
                  }}
                >
                  {title}
                </span>
                <StatusBadge
                  value={isAssigned ? status || "Active" : "Not Assigned"}
                />
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--wise-navy)", marginTop: 2 }}>
                {isAssigned ? (
                  profileHref ? (
                    <Link
                      href={profileHref}
                      style={{ color: "var(--wise-navy)", textDecoration: "none" }}
                    >
                      {personName}
                    </Link>
                  ) : (
                    personName
                  )
                ) : (
                  <span style={{ color: "var(--wise-muted)", fontWeight: 500 }}>
                    {tr("Not assigned yet", "Пока не назначен")}
                  </span>
                )}
              </div>
            </div>
          </div>

          {isAssigned && assignedAt && (
            <span style={{ fontSize: 11.5, color: "var(--wise-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Calendar size={12} />
              {tr("Since", "С")} {String(assignedAt).slice(0, 10)}
            </span>
          )}
        </div>

        <div style={{ fontSize: 12.5, color: "var(--wise-text-secondary)" }}>
          {subtitle}
        </div>

        {isAssigned && (
          <>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "6px 14px",
                fontSize: 12.5,
                color: "var(--wise-text)",
              }}
            >
              {email && (
                <a
                  href={`mailto:${email}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    color: accentColor,
                    textDecoration: "none",
                    fontWeight: 500,
                  }}
                >
                  <Mail size={13} /> {email}
                </a>
              )}
              {phone && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Phone size={13} /> {phone}
                </span>
              )}
              {specialization && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--wise-text-secondary)" }}>
                  <Briefcase size={13} /> {specialization}
                </span>
              )}
              {region && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--wise-text-secondary)" }}>
                  <MapPin size={13} /> {region}
                </span>
              )}
            </div>

            {bio && (
              <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-text-secondary)", lineHeight: 1.45 }}>
                {bio}
              </p>
            )}
          </>
        )}

        <div
          style={{
            paddingTop: 10,
            borderTop: "1px solid var(--wise-border)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
            <strong>{tr("Responsibilities:", "Обязанности:")}</strong> {responsibilities}
          </div>
          {stats && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              <span className={`${styles.badge} ${styles.badgeGray}`}>
                {tr("Tasks:", "Заданий:")} {stats.total ?? 0}
              </span>
              <span className={`${styles.badge} ${styles.badgeSuccess}`}>
                {tr("Accepted:", "Принято:")} {stats.accepted ?? 0}
              </span>
              {(stats.pending ?? 0) + (stats.underReview ?? 0) > 0 && (
                <span className={`${styles.badge} ${styles.badgeBlue}`}>
                  {tr("Active:", "В работе:")}{" "}
                  {(stats.pending ?? 0) + (stats.underReview ?? 0)}
                </span>
              )}
              {(stats.overdue ?? 0) > 0 && (
                <span className={`${styles.badge} ${styles.badgeDanger}`}>
                  {tr("Overdue:", "Просрочено:")} {stats.overdue}
                </span>
              )}
              {(stats.notAccepted ?? 0) > 0 && (
                <span className={`${styles.badge} ${styles.badgeDanger}`}>
                  {tr("Not Accepted:", "Не принято:")} {stats.notAccepted}
                </span>
              )}
            </div>
          )}
          {isStudentViewer && isAssigned && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
              <Link
                href={`/student/meetings?host=${roleKey}`}
                className={styles.smallButton}
                style={{ textDecoration: "none" }}
              >
                <CalendarClock size={12} />
                {tr("Schedule Meeting", "Запланировать встречу")}
              </Link>
              <Link
                href="/student/requests"
                className={styles.smallButton}
                style={{ textDecoration: "none" }}
              >
                <MessageSquareText size={12} />
                {tr("Send Request", "Отправить запрос")}
              </Link>
              <Link
                href="/student/assignments"
                className={styles.smallButton}
                style={{ textDecoration: "none" }}
              >
                <ClipboardList size={12} />
                {roleKey === "mentor"
                  ? tr("Mentor Assignments", "Задания ментора")
                  : tr("Curator Assignments", "Задания куратора")}
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className={styles.panel} style={{ marginBottom: 18 }}>
      <div className={styles.panelHeader} style={{ marginBottom: 14 }}>
        <div>
          <h2>{tr("Assigned Curator & Mentor", "Назначенные куратор и ментор")}</h2>
          <p>
            {tr(
              "Curator and Mentor are independent professionals with separate assignments, review authority, and responsibilities.",
              "Куратор и ментор — два независимых специалиста с раздельными заданиями, проверками и зонами ответственности.",
            )}
          </p>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
          gap: 14,
        }}
      >
        {renderCard({
          roleKey: "curator",
          title: tr("Curator", "Куратор"),
          subtitle: tr(
            "Admissions planning, curator homework, milestone tracking, and application coordination.",
            "Планирование поступления, задания куратора, контроль этапов и заявок.",
          ),
          personName: curator?.curatorName || "",
          personInitials: curator?.curatorInitials || "CU",
          email: curator?.curatorEmail || "",
          phone: curator?.curatorPhone || "",
          specialization: curator?.specialization || "",
          region: curator?.region || "",
          status: curator?.status || "Active",
          bio: curator?.bio || "",
          assignedAt: curator?.assignedAt || null,
          profileHref:
            isAdmin && curator?.curatorId
              ? `/admin/curators/${curator.curatorId}`
              : null,
          stats: curatorStats,
          accentBg: "var(--wise-info-bg)",
          accentBorder: "var(--wise-info-border)",
          accentColor: "var(--wise-info-text)",
          Icon: UserCheck,
          responsibilities: tr(
            "Owns and reviews Curator-created assignments, admissions strategy, and overall progress.",
            "Создаёт и проверяет задания куратора, стратегию поступления и общий прогресс.",
          ),
        })}

        {renderCard({
          roleKey: "mentor",
          title: tr("Mentor", "Ментор"),
          subtitle: tr(
            "Dedicated mentorship, mentor homework, skill/essay guidance, and independent reviews.",
            "Индивидуальное менторство, задания ментора, работа над проектами/эссе и независимые проверки.",
          ),
          personName: mentor?.mentorName || "",
          personInitials: mentor?.mentorInitials || "MN",
          email: mentor?.mentorEmail || "",
          phone: mentor?.mentorPhone || "",
          specialization: mentor?.specialization || "",
          region: mentor?.region || "",
          status: mentor?.status || "Active",
          bio: mentor?.bio || "",
          assignedAt: mentor?.assignedAt || null,
          profileHref:
            isAdmin && mentor?.mentorId
              ? `/admin/mentors/${mentor.mentorId}`
              : null,
          stats: mentorStats,
          accentBg: "var(--wise-purple-bg)",
          accentBorder: "var(--wise-purple-border)",
          accentColor: "var(--wise-purple-text)",
          Icon: Sparkles,
          responsibilities: tr(
            "Owns and reviews Mentor-created assignments, mentorship sessions, and feedback.",
            "Создаёт и проверяет задания ментора, проводит сессии и даёт обратную связь.",
          ),
        })}
      </div>
    </section>
  );
}
