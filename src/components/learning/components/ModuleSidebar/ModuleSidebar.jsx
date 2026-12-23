"use client";

import {
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
} from "lucide-react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "./ModuleSidebar.module.css";

export default function ModuleSidebar({
  modules,
  expandedModules,
  onToggleModule,
  selectedLessonId,
  onSelectLesson,
  isStaff,
  isAdmin = false,
  busy,
  onCreateStage,
  onEditModule,
  onArchiveModule,
  onDeleteModule,
  onReorderModules,
  onCreateLesson,
  onEditStage,
  onArchiveStage,
  onReorderStages,
  onReorderLessons,
}) {
  const { tr } = useLanguage();

  return (
    <aside className={styles.sidebar} aria-label="Learning library curriculum">
      <div className={styles.sidebarHeader}>
        <span className={styles.sidebarTitle}>
          {tr("Curriculum", "Программа")} ({modules.length})
        </span>
      </div>

      {modules.length === 0 ? (
        <div className={styles.emptyState}>
          {isAdmin
            ? tr("No learning modules yet.", "Учебных модулей пока нет.")
            : tr(
                "No learning modules available yet.",
                "Учебные модули пока недоступны.",
              )}
        </div>
      ) : (
        <div className={styles.moduleList}>
          {modules.map((mod, modIdx) => {
            const isExpanded = Boolean(expandedModules[mod.id]);
            const stages = mod.stages || [];
            return (
              <div key={mod.id} className={styles.moduleBlock}>
                <div className={styles.moduleRow}>
                  <button
                    type="button"
                    className={styles.moduleToggle}
                    onClick={() => onToggleModule(mod.id)}
                  >
                    {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    <span className={styles.moduleName}>{mod.title}</span>
                    {isStaff && (() => {
                      const accessMode = mod.access?.mode || mod.accessMode;
                      const targetCount =
                        (mod.access?.groupIds?.length || 0) +
                        (mod.access?.subgroupIds?.length || 0) +
                        (mod.access?.studentIds?.length || 0) +
                        (mod.access?.hiddenStudentsCount || 0);
                      if (accessMode === "ALL_STUDENTS") {
                        return (
                          <span
                            className={styles.accessTagAll}
                            title={tr("Accessible to all students", "Доступно всем студентам")}
                          >
                            {tr("All", "Все")}
                          </span>
                        );
                      }
                      if (targetCount === 0) {
                        return (
                          <span
                            className={styles.accessTagEmpty}
                            title={tr("No students have access", "Никто не имеет доступа")}
                          >
                            {tr("No access", "Нет доступа")}
                          </span>
                        );
                      }
                      return (
                        <span
                          className={styles.accessTagRestricted}
                          title={tr("Restricted access", "Ограниченный доступ")}
                        >
                          {tr("Restricted", "Огранич.")}
                        </span>
                      );
                    })()}
                    {mod.archivedAt && (
                      <span className={styles.archivedTag}>{tr("Archived", "Архив")}</span>
                    )}
                  </button>

                  {isStaff && (
                    <div className={styles.rowActions}>
                      <button
                        type="button"
                        className={styles.microBtn}
                        disabled={busy || modIdx === 0}
                        onClick={() => onReorderModules(modIdx, -1)}
                        title={tr("Move up", "Вверх")}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className={styles.microBtn}
                        disabled={busy || modIdx === modules.length - 1}
                        onClick={() => onReorderModules(modIdx, 1)}
                        title={tr("Move down", "Вниз")}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className={styles.microBtn}
                        disabled={busy}
                        onClick={() => onEditModule(mod)}
                        title={tr("Edit module", "Редактировать модуль")}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className={styles.microBtn}
                        disabled={busy}
                        onClick={() => onArchiveModule(mod)}
                        title={mod.archivedAt ? tr("Restore module", "Восстановить") : tr("Archive module", "Архивировать")}
                      >
                        <Archive size={13} />
                      </button>
                      {isAdmin && onDeleteModule && (
                        <button
                          type="button"
                          className={styles.microBtn}
                          disabled={busy}
                          onClick={() => onDeleteModule(mod)}
                          title={tr("Delete module permanently", "Удалить модуль навсегда")}
                          style={{ color: "var(--wise-danger-text)" }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.microBtn}
                        disabled={busy}
                        onClick={() => onCreateStage(mod.id)}
                        title={tr("Add stage", "Добавить раздел")}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {isExpanded && (
                  <div className={styles.stagesContainer}>
                    {stages.length === 0 ? (
                      <div className={styles.emptyState}>
                        {tr("No stages yet.", "Разделов пока нет.")}
                      </div>
                    ) : (
                      stages.map((stage, stageIdx) => {
                        const lessons = stage.lessons || [];
                        return (
                          <div key={stage.id} className={styles.stageBlock}>
                            <div className={styles.stageHeader}>
                              <span className={styles.stageTitle}>
                                {stage.title}
                                {stage.archivedAt ? ` (${tr("Archived", "Архив")})` : ""}
                              </span>
                              {isStaff && (
                                <div className={styles.rowActions}>
                                  <button
                                    type="button"
                                    className={styles.microBtn}
                                    disabled={busy || stageIdx === 0}
                                    onClick={() => onReorderStages(mod, stageIdx, -1)}
                                    title={tr("Move stage up", "Вверх")}
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.microBtn}
                                    disabled={busy || stageIdx === stages.length - 1}
                                    onClick={() => onReorderStages(mod, stageIdx, 1)}
                                    title={tr("Move stage down", "Вниз")}
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.microBtn}
                                    disabled={busy}
                                    onClick={() => onEditStage(mod.id, stage)}
                                    title={tr("Edit stage", "Редактировать раздел")}
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.microBtn}
                                    disabled={busy}
                                    onClick={() => onArchiveStage(stage)}
                                    title={stage.archivedAt ? tr("Restore stage", "Восстановить") : tr("Archive stage", "Архивировать")}
                                  >
                                    <Archive size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.microBtn}
                                    disabled={busy}
                                    onClick={() => onCreateLesson(stage.id)}
                                    title={tr("Add video lesson", "Добавить видеоурок")}
                                  >
                                    <Plus size={12} />
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className={styles.lessonList}>
                              {lessons.map((lesson, lessonIdx) => {
                                const isSelected = selectedLessonId === lesson.id;
                                const isDone = lesson.progress?.status === "COMPLETED";
                                const isLocked = Boolean(lesson.isLocked);
                                return (
                                  <div
                                    key={lesson.id}
                                    className={`${styles.lessonRow} ${
                                      isSelected ? styles.lessonRowActive : ""
                                    } ${isLocked ? styles.lessonRowLocked : ""}`}
                                  >
                                    <button
                                      type="button"
                                      className={styles.lessonBtn}
                                      onClick={() => onSelectLesson(lesson.id)}
                                    >
                                      {isLocked ? (
                                        <Lock size={14} color="var(--wise-muted-2)" />
                                      ) : isDone ? (
                                        <CheckCircle2 size={14} color="var(--wise-success-dot)" />
                                      ) : (
                                        <PlayCircle size={14} color="var(--wise-info-dot)" />
                                      )}
                                      <span className={styles.lessonText}>{lesson.title}</span>
                                      {(() => {
                                        const totalParts =
                                          lesson.videoProgress?.totalParts ??
                                          lesson.videoCount ??
                                          lesson.videos?.length ??
                                          0;
                                        if (totalParts <= 1) return null;
                                        return (
                                          <span className={styles.partsTag}>
                                            {!isStaff &&
                                            lesson.videoProgress?.completedParts !== undefined
                                              ? `${lesson.videoProgress.completedParts}/${totalParts}`
                                              : `${totalParts} ${tr("vid", "вид")}`}
                                          </span>
                                        );
                                      })()}
                                      {lesson.quiz && (
                                        <span className={styles.quizTag}>
                                          {tr("Quiz", "Квиз")}
                                        </span>
                                      )}
                                    </button>

                                    {isStaff && (
                                      <div className={styles.rowActions}>
                                        <button
                                          type="button"
                                          className={styles.microBtn}
                                          disabled={busy || lessonIdx === 0}
                                          onClick={() =>
                                            onReorderLessons(stage, lessonIdx, -1)
                                          }
                                          title={tr("Move up", "Вверх")}
                                        >
                                          <ArrowUp size={11} />
                                        </button>
                                        <button
                                          type="button"
                                          className={styles.microBtn}
                                          disabled={busy || lessonIdx === lessons.length - 1}
                                          onClick={() =>
                                            onReorderLessons(stage, lessonIdx, 1)
                                          }
                                          title={tr("Move down", "Вниз")}
                                        >
                                          <ArrowDown size={11} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
