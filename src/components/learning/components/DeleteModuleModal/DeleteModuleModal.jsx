"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";

/**
 * Safe permanent Delete Module confirmation dialog.
 * Loads exact backend delete-impact breakdown before allowing permanent deletion.
 */
export default function DeleteModuleModal({
  moduleTarget,
  busy = false,
  externalError = "",
  onConfirmDelete,
  onClose,
}) {
  const { tr } = useLanguage();
  const [impactState, setImpactState] = useState({
    moduleId: null,
    impact: null,
    error: "",
  });
  const [confirmedModuleId, setConfirmedModuleId] = useState(null);
  const confirmed = Boolean(moduleTarget?.id && confirmedModuleId === moduleTarget.id);

  useEffect(() => {
    if (!moduleTarget?.id) return;
    let active = true;
    const targetId = moduleTarget.id;
    learningApi
      .getModuleDeleteImpact(targetId)
      .then((res) => {
        if (active) setImpactState({ moduleId: targetId, impact: res, error: "" });
      })
      .catch((err) => {
        if (active) {
          setImpactState({
            moduleId: targetId,
            impact: null,
            error:
              err instanceof Error
                ? err.message
                : tr("Could not inspect module dependencies.", "Не удалось проверить связанные данные модуля."),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [moduleTarget?.id, tr]);

  if (!moduleTarget) return null;
  const loading = impactState.moduleId !== moduleTarget.id;
  const impact = impactState.moduleId === moduleTarget.id ? impactState.impact : null;
  const error = impactState.moduleId === moduleTarget.id ? impactState.error : "";

  return (
    <Modal
      title={tr(`Delete Module — ${moduleTarget.title}`, `Удалить модуль — ${moduleTarget.title}`)}
      subtitle={tr(
        "Permanent deletion cannot be undone. Use Archive instead if you may need to restore this module later.",
        "Удаление необратимо. Используйте Архивацию, если модуль может понадобиться позже.",
      )}
      onClose={onClose}
      maxWidth={560}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 10,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13,
            display: "flex",
            gap: 10,
            alignItems: "flex-start",
          }}
        >
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>
              {tr("Warning: Related data will be permanently deleted!", "Внимание: связанные данные будут удалены навсегда!")}
            </strong>
            <div style={{ marginTop: 4 }}>
              {tr(
                "Deleting this module will permanently remove all stages, video lessons, quizzes, student progress, and access rules linked to it.",
                "Удаление модуля безвозвратно удалит все его разделы, видеоуроки, квизы, прогресс учеников и настройки доступа.",
              )}
            </div>
          </div>
        </div>

        {(externalError || error) && (
          <div
            role="alert"
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-danger-bg)",
              border: "1px solid var(--wise-danger-border)",
              color: "var(--wise-danger-text)",
              fontSize: 13,
            }}
          >
            {externalError || error}
          </div>
        )}

        {loading ? (
          <div style={{ fontSize: 13, color: "var(--wise-muted)" }}>
            {tr("Calculating related records...", "Подсчёт связанных данных...")}
          </div>
        ) : impact ? (
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              border: "1px solid var(--wise-border)",
              background: "var(--wise-surface-alt)",
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(140px, 1fr))",
              gap: 8,
              fontSize: 13,
            }}
          >
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Stages:", "Разделы:")}</span>{" "}
              <strong>{impact.stagesCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Video Lessons:", "Видеоуроки:")}</span>{" "}
              <strong>{impact.lessonsCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Video Parts:", "Видео части:")}</span>{" "}
              <strong>{impact.videosCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Quizzes:", "Квизы:")}</span>{" "}
              <strong>{impact.quizzesCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Quiz Attempts:", "Попытки квизов:")}</span>{" "}
              <strong>{impact.quizAttemptsCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Student Progress Records:", "Записи прогресса:")}</span>{" "}
              <strong>{impact.studentProgressCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Group Access Rules:", "Групповые доступы:")}</span>{" "}
              <strong>{impact.groupAccessCount}</strong>
            </div>
            <div>
              <span style={{ color: "var(--wise-muted)" }}>{tr("Individual Access Rules:", "Индивидуальные доступы:")}</span>{" "}
              <strong>{impact.studentAccessCount}</strong>
            </div>
          </div>
        ) : null}

        <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            fontSize: 13,
            cursor: "pointer",
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid var(--wise-border)",
          }}
        >
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) =>
              setConfirmedModuleId(e.target.checked ? moduleTarget.id : null)
            }
            style={{ marginTop: 2 }}
          />
          <span>
            {tr(
              `I understand that deleting "${moduleTarget.title}" permanently removes all data listed above and cannot be undone.`,
              `Я понимаю, что удаление модуля «${moduleTarget.title}» навсегда удалит все перечисленные данные без возможности восстановления.`,
            )}
          </span>
        </label>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
            disabled={busy}
          >
            {tr("Cancel", "Отмена")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            style={{
              background: confirmed ? "#dc2626" : undefined,
              borderColor: confirmed ? "#dc2626" : undefined,
            }}
            disabled={!confirmed || busy || loading}
            onClick={() => onConfirmDelete?.(moduleTarget)}
          >
            <Trash2 size={14} />{" "}
            {busy ? tr("Deleting...", "Удаление...") : tr("Delete Module Permanently", "Удалить модуль навсегда")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
