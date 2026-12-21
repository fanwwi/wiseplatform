"use client";

import { CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { useLanguage } from "../../i18n/LanguageContext";
import { buildExamHeadlineItems } from "../../lib/apiMappers";

/**
 * Dynamic Academic Headlines & Flexible Examination Scores section.
 * Displays GPA, Grading Scale, and every added examination (IELTS, SAT, TOEFL,
 * CSCA, ACT, Duolingo, Cambridge English, GRE, GMAT, or any custom exam)
 * while preserving legacy headline fields as fallback.
 */
export default function AcademicHeadlinesSection({
  profile,
  canWrite = false,
  onAddExam,
  onEditExam,
  onRemoveExam,
  onEditSummary,
}) {
  const { tr } = useLanguage();
  if (!profile) return null;

  const examHeadlines = buildExamHeadlineItems(profile);

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2>
            {tr(
              "Academic Headlines & Exam Scores",
              "Академические показатели и экзамены",
            )}
          </h2>
          <p>
            {tr(
              "GPA, grading scale, and all standardized or custom examinations (IELTS, SAT, TOEFL, CSCA, or any custom exam).",
              "GPA, шкала оценивания и все экзамены (IELTS, SAT, TOEFL, CSCA и любые другие экзамены).",
            )}
          </p>
        </div>
        {canWrite && (
          <div className={styles.rowActions}>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={onAddExam}
            >
              <Plus size={14} />
              {tr("Add Exam", "Добавить экзамен")}
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onEditSummary}
            >
              <Pencil size={14} />
              {tr("Edit summary", "Редактировать")}
            </button>
          </div>
        )}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 11,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface-alt)",
          }}
        >
          <div
            style={{
              fontSize: 11.5,
              color: "var(--wise-muted)",
              fontWeight: 600,
            }}
          >
            GPA
          </div>
          <div
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: "var(--wise-navy)",
              marginTop: 4,
            }}
          >
            {profile.gpa || "—"}
          </div>
        </div>

        <div
          style={{
            padding: "12px 14px",
            borderRadius: 11,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface-alt)",
          }}
        >
          <div
            style={{
              fontSize: 11.5,
              color: "var(--wise-muted)",
              fontWeight: 600,
            }}
          >
            {tr("Grading Scale", "Шкала")}
          </div>
          <div
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: "var(--wise-navy)",
              marginTop: 4,
            }}
          >
            {profile.gradingScale || "—"}
          </div>
        </div>

        {examHeadlines.map((exam) => {
          const isPlanned =
            exam.rawResultStatus === "PLANNED" ||
            exam.rawResultStatus === "REGISTERED" ||
            exam.rawResultStatus === "AWAITING_RESULTS";
          const scoreLabel = exam.score
            ? `${exam.score}${exam.maxScore ? ` / ${exam.maxScore}` : ""}`
            : exam.targetScore
              ? `${tr("Target", "Цель")}: ${exam.targetScore}${exam.maxScore ? ` / ${exam.maxScore}` : ""}`
              : tr("Planned", "Запланирован");

          return (
            <div
              key={exam.id}
              style={{
                padding: "12px 14px",
                borderRadius: 11,
                border: "1px solid var(--wise-border)",
                background: "var(--wise-surface-alt)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 4,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    fontSize: 11.5,
                    color: "var(--wise-muted)",
                    fontWeight: 700,
                  }}
                >
                  {exam.name}
                </div>
                {canWrite && exam.raw && (
                  <div style={{ display: "inline-flex", gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => onEditExam?.(exam.raw)}
                      title={tr("Edit exam", "Редактировать экзамен")}
                      style={{
                        background: "none",
                        border: 0,
                        padding: 2,
                        cursor: "pointer",
                        color: "var(--wise-muted)",
                      }}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveExam?.(exam.raw)}
                      title={tr("Remove exam", "Удалить экзамен")}
                      style={{
                        background: "none",
                        border: 0,
                        padding: 2,
                        cursor: "pointer",
                        color: "var(--wise-danger-text)",
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                )}
              </div>

              <div
                style={{
                  fontSize: 15.5,
                  fontWeight: 700,
                  color: "var(--wise-navy)",
                }}
              >
                {scoreLabel}
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  alignItems: "center",
                  fontSize: 11,
                  color: "var(--wise-muted)",
                }}
              >
                <span
                  className={`${styles.badge} ${
                    isPlanned ? styles.badgeBlue : styles.badgeSuccess
                  }`}
                  style={{ fontSize: 10, padding: "1px 6px" }}
                >
                  {exam.resultStatus}
                </span>
                {exam.testDate && <span>{exam.testDate}</span>}
                {exam.isVerified && (
                  <CheckCircle2 size={12} color="var(--wise-success-text)" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {examHeadlines.length === 0 && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            border: "1px dashed var(--wise-border)",
            background: "var(--wise-surface)",
            fontSize: 13,
            color: "var(--wise-muted)",
            marginBottom: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span>
            {tr(
              "No exams added yet. Add IELTS, SAT, TOEFL, CSCA, ACT, Duolingo, or any custom examination.",
              "Экзамены пока не добавлены. Добавьте IELTS, SAT, TOEFL, CSCA, ACT, Duolingo или любой другой экзамен.",
            )}
          </span>
          {canWrite && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={onAddExam}
            >
              <Plus size={13} /> {tr("Add Exam", "Добавить экзамен")}
            </button>
          )}
        </div>
      )}

      {profile.intendedMajors?.length > 0 && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            marginBottom: 12,
          }}
        >
          {profile.intendedMajors.map((m) => (
            <span key={m} className={`${styles.badge} ${styles.badgeBlue}`}>
              {m}
            </span>
          ))}
        </div>
      )}

      {profile.academicSummary && (
        <p
          style={{
            margin: 0,
            fontSize: 13.5,
            color: "var(--wise-text-secondary)",
            lineHeight: 1.6,
          }}
        >
          {profile.academicSummary}
        </p>
      )}
    </div>
  );
}
