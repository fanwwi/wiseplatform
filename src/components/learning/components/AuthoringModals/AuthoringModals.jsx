"use client";

import { Plus, Trash2 } from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "./AuthoringModals.module.css";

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
  busy,
}) {
  const { tr } = useLanguage();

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
          maxWidth={480}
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
              {tr("Visible to students", "Доступно студентам")}
            </label>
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
            "Store an external video link (YouTube, Vimeo, Loom, or HTTPS URL). Video files are not uploaded.",
            "Укажите внешнюю ссылку на видео (YouTube, Vimeo, Loom или HTTPS).",
          )}
          onClose={() => setLessonModal(null)}
          maxWidth={540}
        >
          <form onSubmit={onSaveLesson} className={styles.form}>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Lesson Title *", "Название урока *")}</label>
              <input
                required
                className={styles.input}
                value={lessonModal.title}
                onChange={(e) => setLessonModal({ ...lessonModal, title: e.target.value })}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>
                {tr("External Video URL *", "Внешняя ссылка на видео *")}
              </label>
              <input
                type="url"
                required
                className={styles.input}
                value={lessonModal.externalVideoUrl}
                onChange={(e) =>
                  setLessonModal({ ...lessonModal, externalVideoUrl: e.target.value })
                }
                placeholder="https://www.youtube.com/watch?v=..."
              />
            </div>
            <div className={styles.row2}>
              <div className={styles.field}>
                <label className={styles.label}>
                  {tr("Duration (minutes)", "Длительность (мин)")}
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
            <div className={styles.field}>
              <label className={styles.label}>{tr("Description", "Описание")}</label>
              <textarea
                className={styles.textarea}
                value={lessonModal.description}
                onChange={(e) =>
                  setLessonModal({ ...lessonModal, description: e.target.value })
                }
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
