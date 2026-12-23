"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { parseVideoUrl } from "../../../../lib/videoEmbed";
import ModuleAccessSelector from "../ModuleAccessSelector/ModuleAccessSelector";
import SubtitleManager from "../SubtitleManager/SubtitleManager";
import styles from "./AuthoringModals.module.css";

function createEmptyVideoItem() {
  return {
    localKey: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    id: undefined,
    title: "",
    externalVideoUrl: "",
    description: "",
    durationMinutes: "",
  };
}

export default function AuthoringModals({
  moduleModal,
  setModuleModal,
  onSaveModule,
  stageModal,
  setStageModal,
  onSaveStage,
  lessonModal,
  setLessonModal,
  onSaveLesson,
  quizModal,
  setQuizModal,
  onSaveQuiz,
  onSubtitlesChanged,
  busy,
}) {
  const { tr } = useLanguage();
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  const updateLessonVideo = (index, patch) => {
    setLessonModal((prev) => {
      if (!prev) return prev;
      const next = [...(prev.videos || [])];
      next[index] = { ...next[index], ...patch };
      return { ...prev, videos: next };
    });
  };

  const moveLessonVideo = (fromIdx, toIdx) => {
    setLessonModal((prev) => {
      if (!prev) return prev;
      const list = [...(prev.videos || [])];
      if (toIdx < 0 || toIdx >= list.length || fromIdx === toIdx) return prev;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return { ...prev, videos: list };
    });
  };

  const removeLessonVideo = (index) => {
    setLessonModal((prev) => {
      if (!prev || (prev.videos || []).length <= 1) return prev;
      return {
        ...prev,
        videos: prev.videos.filter((_, idx) => idx !== index),
      };
    });
  };

  const addLessonVideo = () => {
    setLessonModal((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        videos: [...(prev.videos || []), createEmptyVideoItem()],
      };
    });
  };

  return (
    <>
      {moduleModal && (
        <Modal
          title={
            moduleModal.mode === "create"
              ? tr("New Learning Module", "Новый модуль")
              : tr("Edit Learning Module", "Редактировать модуль")
          }
          onClose={() => setModuleModal(null)}
          maxWidth={620}
        >
          <form onSubmit={onSaveModule} className={styles.form}>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Module Title *", "Название модуля *")}</label>
              <input
                required
                className={styles.input}
                value={moduleModal.title}
                onChange={(e) => setModuleModal({ ...moduleModal, title: e.target.value })}
                placeholder={tr("e.g., University Research", "например, Выбор университетов")}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label}>{tr("Description", "Описание")}</label>
              <textarea
                className={styles.textarea}
                value={moduleModal.description}
                onChange={(e) =>
                  setModuleModal({ ...moduleModal, description: e.target.value })
                }
              />
            </div>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={Boolean(moduleModal.isActive)}
                onChange={(e) =>
                  setModuleModal({ ...moduleModal, isActive: e.target.checked })
                }
              />
              {tr("Module active (published)", "Модуль активен (опубликован)")}
            </label>

            <ModuleAccessSelector
              mode={moduleModal.mode}
              accessMode={moduleModal.accessMode}
              groupIds={moduleModal.groupIds || []}
              subgroupIds={moduleModal.subgroupIds || []}
              studentIds={moduleModal.studentIds || []}
              initialSelectedStudents={moduleModal.initialSelectedStudents || []}
              hiddenStudentsCount={moduleModal.hiddenStudentsCount || 0}
              onChange={(nextAccess) =>
                setModuleModal((prev) =>
                  prev
                    ? {
                        ...prev,
                        accessMode: nextAccess.accessMode,
                        groupIds: nextAccess.groupIds,
                        subgroupIds: nextAccess.subgroupIds,
                        studentIds: nextAccess.studentIds,
                      }
                    : prev,
                )
              }
            />

            <div className={styles.actions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setModuleModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Module", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {stageModal && (
        <Modal
          title={
            stageModal.mode === "create"
              ? tr("New Stage", "Новый раздел")
              : tr("Edit Stage", "Редактировать раздел")
          }
          onClose={() => setStageModal(null)}
          maxWidth={460}
        >
          <form onSubmit={onSaveStage} className={styles.form}>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Stage Title *", "Название раздела *")}</label>
              <input
                required
                className={styles.input}
                value={stageModal.title}
                onChange={(e) => setStageModal({ ...stageModal, title: e.target.value })}
                placeholder={tr("e.g., Building a University List", "например, Формирование списка")}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Description", "Описание")}</label>
              <textarea
                className={styles.textarea}
                value={stageModal.description}
                onChange={(e) =>
                  setStageModal({ ...stageModal, description: e.target.value })
                }
              />
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setStageModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Stage", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {lessonModal && (
        <Modal
          title={
            lessonModal.mode === "create"
              ? tr("Add Video Lesson", "Добавить видеоурок")
              : tr("Edit Video Lesson", "Редактировать видеоурок")
          }
          subtitle={tr(
            "Add Cloudflare Stream (recommended for private signed playback) or YouTube/Vimeo/Loom links. Replacing a URL in place preserves the video ID, quiz, and student progress.",
            "Добавьте Cloudflare Stream (рекомендуется для приватного подписанного видео) или ссылки YouTube/Vimeo/Loom. Замена ссылки сохраняет ID видео, квиз и прогресс студентов.",
          )}
          onClose={() => setLessonModal(null)}
          maxWidth={640}
        >
          <form onSubmit={onSaveLesson} className={styles.form}>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Lesson Title *", "Название урока *")}</label>
              <input
                required
                className={styles.input}
                value={lessonModal.title}
                onChange={(e) => setLessonModal({ ...lessonModal, title: e.target.value })}
                placeholder={tr("e.g., Introduction to React", "например, Введение в React")}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label}>{tr("Lesson Description", "Описание урока")}</label>
              <textarea
                className={`${styles.textarea} ${styles.compactTextarea}`}
                value={lessonModal.description}
                onChange={(e) =>
                  setLessonModal({ ...lessonModal, description: e.target.value })
                }
              />
            </div>

            <div className={styles.row2}>
              <div className={styles.field}>
                <label className={styles.label}>
                  {tr("Total Duration (minutes, optional)", "Общая длительность (мин)")}
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  className={styles.input}
                  value={lessonModal.durationMinutes}
                  onChange={(e) =>
                    setLessonModal({ ...lessonModal, durationMinutes: e.target.value })
                  }
                />
              </div>
              <div className={styles.field} style={{ justifyContent: "flex-end" }}>
                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={Boolean(lessonModal.isActive)}
                    onChange={(e) =>
                      setLessonModal({ ...lessonModal, isActive: e.target.checked })
                    }
                  />
                  {tr("Active lesson", "Активный урок")}
                </label>
              </div>
            </div>

            {/* Repeatable multi-video list */}
            <div className={styles.videosSection}>
              <div className={styles.videosSectionHead}>
                <span className={styles.label}>
                  {tr("Videos", "Видео части")} ({(lessonModal.videos || []).length}) *
                </span>
                <span className={styles.videosHint}>
                  {tr(
                    "Students watch parts in order before unlocking the lesson quiz.",
                    "Студенты смотрят части по порядку до открытия квиза.",
                  )}
                </span>
              </div>

              {(lessonModal.videos || []).map((vid, idx) => {
                const rawUrl = (vid.externalVideoUrl || "").trim();
                const parsed = rawUrl ? parseVideoUrl(rawUrl) : null;
                const isDragging = dragIndex === idx;
                const isOver = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;

                return (
                  <div
                    key={vid.id || vid.localKey || idx}
                    className={`${styles.videoCard} ${isDragging ? styles.videoCardDragging : ""} ${isOver ? styles.videoCardOver : ""}`}
                    draggable={(lessonModal.videos || []).length > 1}
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIndex !== idx) setDragOverIndex(idx);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIndex !== null && dragIndex !== idx) {
                        moveLessonVideo(dragIndex, idx);
                      }
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                  >
                    <div className={styles.videoCardHead}>
                      <div className={styles.videoCardTitle}>
                        {(lessonModal.videos || []).length > 1 && (
                          <span
                            className={styles.dragHandle}
                            title={tr("Drag to reorder", "Перетащите для сортировки")}
                          >
                            <GripVertical size={14} />
                          </span>
                        )}
                        <span>
                          {tr("Video", "Видео")} {idx + 1}
                        </span>
                        {rawUrl && (
                          <span
                            className={`${styles.providerBadge} ${
                              !parsed
                                ? styles.providerInvalid
                                : !parsed.isEmbeddable
                                  ? styles.providerExternal
                                  : ""
                            }`}
                          >
                            {!parsed
                              ? tr("Invalid URL", "Неверная ссылка")
                              : parsed.protectionLevel === "SIGNED_PRIVATE"
                                ? `${parsed.providerLabel} · ${tr("Signed Private", "Приватный поток")}`
                                : parsed.isEmbeddable
                                  ? `${parsed.providerLabel} · ${tr("Privacy Embed", "Защищённое встраивание")}`
                                  : parsed.providerLabel}
                          </span>
                        )}
                      </div>

                      <div className={styles.videoControls}>
                        <button
                          type="button"
                          className={styles.microBtn}
                          disabled={idx === 0}
                          onClick={() => moveLessonVideo(idx, idx - 1)}
                          title={tr("Move up", "Вверх")}
                          aria-label={tr("Move video up", "Переместить видео вверх")}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.microBtn}
                          disabled={idx === (lessonModal.videos || []).length - 1}
                          onClick={() => moveLessonVideo(idx, idx + 1)}
                          title={tr("Move down", "Вниз")}
                          aria-label={tr("Move video down", "Переместить видео вниз")}
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.removeBtn}
                          disabled={(lessonModal.videos || []).length <= 1}
                          onClick={() => removeLessonVideo(idx)}
                          title={tr("Remove video", "Удалить видео")}
                          aria-label={tr("Remove video", "Удалить видео")}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>
                        {tr("Video URL or Cloudflare Stream UID *", "Ссылка на видео или Cloudflare Stream UID *")}
                      </label>
                      <input
                        type="text"
                        required
                        className={styles.input}
                        value={vid.externalVideoUrl}
                        onChange={(e) =>
                          updateLessonVideo(idx, { externalVideoUrl: e.target.value })
                        }
                        placeholder="https://customer-xxx.cloudflarestream.com/<uid>/iframe or https://www.youtube.com/watch?v=..."
                      />
                    </div>

                    <div className={styles.row2}>
                      <div className={styles.field}>
                        <label className={styles.label}>
                          {tr("Part Title (optional)", "Название части (опционально)")}
                        </label>
                        <input
                          className={styles.input}
                          value={vid.title || ""}
                          onChange={(e) => updateLessonVideo(idx, { title: e.target.value })}
                          placeholder={tr(
                            `e.g., Part ${idx + 1} Overview`,
                            `например, Часть ${idx + 1}: Введение`,
                          )}
                        />
                      </div>
                      <div className={styles.field}>
                        <label className={styles.label}>
                          {tr("Duration (min, optional)", "Длительность (мин)")}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={600}
                          className={styles.input}
                          value={vid.durationMinutes ?? ""}
                          onChange={(e) =>
                            updateLessonVideo(idx, { durationMinutes: e.target.value })
                          }
                        />
                      </div>
                    </div>

                    <div className={styles.field}>
                      <label className={styles.label}>
                        {tr("Description (optional)", "Описание (опционально)")}
                      </label>
                      <textarea
                        className={`${styles.textarea} ${styles.compactTextarea}`}
                        value={vid.description || ""}
                        onChange={(e) =>
                          updateLessonVideo(idx, { description: e.target.value })
                        }
                        placeholder={tr(
                          "Brief summary of what this video part covers...",
                          "Краткое описание этой части видео...",
                        )}
                      />
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                className={styles.addVideoBtn}
                onClick={addLessonVideo}
                disabled={(lessonModal.videos || []).length >= 30}
              >
                <Plus size={14} /> {tr("Add another video", "Добавить ещё видео")}
              </button>
            </div>

            {/* Lesson-level access settings */}
            <div className={styles.field}>
              <label className={styles.label}>
                {tr("Video Lesson Access", "Доступ к видеоуроку")}
              </label>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                {[
                  { id: "INHERIT_MODULE", en: "Inherit from Module", ru: "Наследовать от модуля" },
                  { id: "ALL_STUDENTS", en: "All Students", ru: "Для всех учеников" },
                  { id: "RESTRICTED", en: "Specific Groups / Students", ru: "Выбранным группам / ученикам" },
                ].map((opt) => {
                  const active = (lessonModal.accessMode || "INHERIT_MODULE") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`${adminStyles.filterPill} ${active ? adminStyles.filterPillActive : ""}`}
                      onClick={() =>
                        setLessonModal({
                          ...lessonModal,
                          accessMode: opt.id,
                          ...(opt.id !== "RESTRICTED"
                            ? { groupIds: [], subgroupIds: [], studentIds: [] }
                            : {}),
                        })
                      }
                    >
                      {tr(opt.en, opt.ru)}
                    </button>
                  );
                })}
              </div>
              {lessonModal.accessMode === "RESTRICTED" && (
                <ModuleAccessSelector
                  accessMode="RESTRICTED"
                  groupIds={lessonModal.groupIds || []}
                  subgroupIds={lessonModal.subgroupIds || []}
                  studentIds={lessonModal.studentIds || []}
                  initialSelectedStudents={lessonModal.initialSelectedStudents || []}
                  hiddenStudentsCount={lessonModal.hiddenStudentsCount || 0}
                  onChange={(nextAccess) =>
                    setLessonModal({
                      ...lessonModal,
                      accessMode:
                        nextAccess.accessMode === "ALL_STUDENTS"
                          ? "ALL_STUDENTS"
                          : "RESTRICTED",
                      groupIds: nextAccess.groupIds,
                      subgroupIds: nextAccess.subgroupIds,
                      studentIds: nextAccess.studentIds,
                    })
                  }
                  disabled={busy}
                />
              )}
            </div>

            {/* Subtitle management inside Lesson Editor */}
            <div className={styles.field}>
              <SubtitleManager
                lessonId={lessonModal.id || null}
                videos={(lessonModal.videos || []).filter(
                  (v) => v?.id && v.id !== lessonModal.id && !v.isVirtual,
                )}
                onChanged={onSubtitlesChanged}
              />
            </div>

            <div className={styles.actions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setLessonModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Lesson", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {quizModal && (
        <Modal
          title={tr("Lesson Quiz Editor", "Редактор квиза")}
          subtitle={quizModal.lesson?.title}
          onClose={() => setQuizModal(null)}
          maxWidth={680}
        >
          <form onSubmit={onSaveQuiz} className={styles.form}>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Quiz Title *", "Название квиза *")}</label>
              <input
                required
                className={styles.input}
                value={quizModal.title}
                onChange={(e) => setQuizModal({ ...quizModal, title: e.target.value })}
              />
            </div>

            <div className={styles.row2}>
              <div className={styles.field}>
                <label className={styles.label}>
                  {tr("Passing Score (%)", "Проходной балл (%)")}
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  className={styles.input}
                  value={quizModal.passingScorePercent}
                  onChange={(e) =>
                    setQuizModal({ ...quizModal, passingScorePercent: e.target.value })
                  }
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label}>
                  {tr("Max Attempts (empty = unlimited)", "Макс. попыток (пусто = без лимита)")}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  className={styles.input}
                  value={quizModal.maxAttempts}
                  onChange={(e) =>
                    setQuizModal({ ...quizModal, maxAttempts: e.target.value })
                  }
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label}>
                  {tr("Retry Cooldown (min)", "Пауза повтора (мин)")}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1440}
                  className={styles.input}
                  value={quizModal.retryCooldownMinutes}
                  onChange={(e) =>
                    setQuizModal({ ...quizModal, retryCooldownMinutes: e.target.value })
                  }
                />
              </div>
            </div>

            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={Boolean(quizModal.isRequired)}
                onChange={(e) =>
                  setQuizModal({ ...quizModal, isRequired: e.target.checked })
                }
              />
              {tr(
                "Require passing this quiz before unlocking the next lesson",
                "Требовать прохождение квиза для открытия следующего урока",
              )}
            </label>

            {(quizModal.questions || []).map((q, qIdx) => (
              <div key={qIdx} className={styles.questionCard}>
                <div className={styles.questionHead}>
                  <span>
                    {tr("Question", "Вопрос")} #{qIdx + 1}
                  </span>
                  {quizModal.questions.length > 1 && (
                    <button
                      type="button"
                      className={styles.removeBtn}
                      onClick={() =>
                        setQuizModal({
                          ...quizModal,
                          questions: quizModal.questions.filter((_, idx) => idx !== qIdx),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                <input
                  required
                  className={styles.input}
                  placeholder={tr("Question text...", "Текст вопроса...")}
                  value={q.prompt}
                  onChange={(e) => {
                    const next = [...quizModal.questions];
                    next[qIdx] = { ...q, prompt: e.target.value };
                    setQuizModal({ ...quizModal, questions: next });
                  }}
                />

                {q.options.map((opt, optIdx) => (
                  <div key={optIdx} className={styles.optionRow}>
                    <input
                      type="radio"
                      name={`correct-opt-${qIdx}`}
                      checked={Number(q.correctOptionIndex) === optIdx}
                      onChange={() => {
                        const next = [...quizModal.questions];
                        next[qIdx] = { ...q, correctOptionIndex: optIdx };
                        setQuizModal({ ...quizModal, questions: next });
                      }}
                      title={tr("Mark as correct answer", "Правильный ответ")}
                    />
                    <input
                      required
                      className={styles.input}
                      placeholder={`${tr("Option", "Вариант")} ${optIdx + 1}`}
                      value={opt}
                      onChange={(e) => {
                        const next = [...quizModal.questions];
                        const opts = [...q.options];
                        opts[optIdx] = e.target.value;
                        next[qIdx] = { ...q, options: opts };
                        setQuizModal({ ...quizModal, questions: next });
                      }}
                    />
                    {q.options.length > 2 && (
                      <button
                        type="button"
                        className={styles.removeBtn}
                        onClick={() => {
                          const next = [...quizModal.questions];
                          const opts = q.options.filter((_, idx) => idx !== optIdx);
                          const nextCorrect =
                            q.correctOptionIndex >= opts.length ? 0 : q.correctOptionIndex;
                          next[qIdx] = { ...q, options: opts, correctOptionIndex: nextCorrect };
                          setQuizModal({ ...quizModal, questions: next });
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}

                <div>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={() => {
                      const next = [...quizModal.questions];
                      next[qIdx] = { ...q, options: [...q.options, ""] };
                      setQuizModal({ ...quizModal, questions: next });
                    }}
                  >
                    <Plus size={12} /> {tr("Add Option", "Добавить вариант")}
                  </button>
                </div>
              </div>
            ))}

            <div>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() =>
                  setQuizModal({
                    ...quizModal,
                    questions: [
                      ...quizModal.questions,
                      { prompt: "", options: ["", ""], correctOptionIndex: 0, explanation: "" },
                    ],
                  })
                }
              >
                <Plus size={14} /> {tr("Add Question", "Добавить вопрос")}
              </button>
            </div>

            <div className={styles.actions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setQuizModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Quiz", "Сохранить квиз")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
