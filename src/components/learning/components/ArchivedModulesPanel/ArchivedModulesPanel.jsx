"use client";

import { Archive, BookOpen, Calendar, Layers, PlayCircle, RotateCcw, Trash2 } from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";

/**
 * Dedicated Archived Modules panel inside Learning Library / Curriculum.
 * Shows all archived modules with preserved stages, video lessons, and access rules,
 * allowing staff to Restore or (Admin) Permanently Delete them.
 */
export default function ArchivedModulesPanel({
  archivedModules = [],
  loading = false,
  busy = false,
  isAdmin = false,
  onRestoreModule,
  onRequestDeleteModule,
}) {
  const { tr } = useLanguage();

  if (loading && archivedModules.length === 0) {
    return (
      <section className={styles.panel}>
        <div className={styles.emptyState}>
          <Archive size={28} />
          <h3>{tr("Loading archived modules...", "Загрузка архивированных модулей...")}</h3>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Archive size={18} /> {tr("Archived Modules", "Архивированные модули")} ({archivedModules.length})
          </h2>
          <p>
            {tr(
              "All stages, video lessons, quizzes, student progress, and access rules are safely preserved while a module is archived. Restore anytime or permanently delete.",
              "Все разделы, видеоуроки, квизы, прогресс учеников и настройки доступа сохраняются в архиве. Вы можете восстановить модуль в любой момент или удалить его навсегда.",
            )}
          </p>
        </div>
      </div>

      {archivedModules.length === 0 ? (
        <div className={styles.emptyState}>
          <Archive size={30} />
          <h3>{tr("No archived modules", "Нет архивированных модулей")}</h3>
          <p>
            {tr(
              "When you archive a learning module, it will appear here so you can restore it later.",
              "Когда вы архивируете учебный модуль, он появится здесь — его можно будет легко восстановить.",
            )}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {archivedModules.map((mod) => {
            const stagesCount = (mod.stages || []).length;
            const lessons = (mod.stages || []).flatMap((st) => st.lessons || []);
            const lessonsCount = lessons.length;
            const videosCount = lessons.reduce(
              (acc, l) => acc + (l.videoCount ?? l.videos?.length ?? 1),
              0,
            );
            const archivedDate = mod.archivedAt
              ? new Date(mod.archivedAt).toLocaleDateString()
              : "—";

            return (
              <div
                key={mod.id}
                style={{
                  padding: "14px 16px",
                  borderRadius: 12,
                  border: "1px solid var(--wise-border)",
                  background: "var(--wise-surface-alt)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 14,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <BookOpen size={15} color="var(--wise-muted)" />
                    <strong style={{ fontSize: 15, color: "var(--wise-navy)" }}>
                      {mod.title}
                    </strong>
                    <span className={`${styles.badge} ${styles.badgeGray}`}>
                      {tr("Archived", "В архиве")}
                    </span>
                    <span className={`${styles.badge} ${styles.badgeBlue}`}>
                      {mod.accessMode === "ALL_STUDENTS"
                        ? tr("All students", "Все ученики")
                        : tr("Restricted", "Ограниченный доступ")}
                    </span>
                  </div>
                  {mod.description && (
                    <p style={{ margin: "5px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                      {mod.description}
                    </p>
                  )}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                      marginTop: 6,
                      fontSize: 12,
                      color: "var(--wise-muted)",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Layers size={12} /> {stagesCount} {tr("stage(s)", "раздел.")}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <PlayCircle size={12} /> {lessonsCount} {tr("lesson(s)", "урок.")} ({videosCount} {tr("video(s)", "видео")})
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Calendar size={12} /> {tr("Archived:", "Архивировано:")} {archivedDate}
                    </span>
                  </div>
                </div>

                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={busy}
                    onClick={() => onRestoreModule?.(mod)}
                  >
                    <RotateCcw size={14} /> {tr("Restore Module", "Восстановить модуль")}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      style={{ color: "var(--wise-danger-text)" }}
                      disabled={busy}
                      onClick={() => onRequestDeleteModule?.(mod)}
                    >
                      <Trash2 size={14} /> {tr("Delete Module", "Удалить модуль")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
