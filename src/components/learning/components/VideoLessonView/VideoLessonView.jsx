"use client";

import {
  Archive,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Lock,
  Pencil,
  Video,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../../../lib/urlSafety";
import styles from "./VideoLessonView.module.css";

function buildEmbedVideoUrl(rawUrl) {
  const safe = toSafeExternalUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();

    if (host.includes("youtube.com")) {
      const vid = parsed.searchParams.get("v");
      if (vid && /^[a-zA-Z0-9_-]{6,}$/.test(vid)) {
        return `https://www.youtube-nocookie.com/embed/${vid}`;
      }
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parts[0] === "embed" && parts[1]) {
        return `https://www.youtube-nocookie.com/embed/${parts[1]}`;
      }
    }
    if (host === "youtu.be") {
      const vid = parsed.pathname.replace(/^\//, "").split("/")[0];
      if (vid && /^[a-zA-Z0-9_-]{6,}$/.test(vid)) {
        return `https://www.youtube-nocookie.com/embed/${vid}`;
      }
    }
    if (host.includes("vimeo.com")) {
      const match = parsed.pathname.match(/\/(\d+)/);
      if (match?.[1]) {
        return `https://player.vimeo.com/video/${match[1]}`;
      }
    }
    if (host.includes("loom.com")) {
      const match = parsed.pathname.match(/\/share\/([a-zA-Z0-9]+)/);
      if (match?.[1]) {
        return `https://www.loom.com/embed/${match[1]}`;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export default function VideoLessonView({
  lesson,
  breadcrumb,
  isStaff,
  isStudent,
  busy,
  quizAnswers,
  onSelectAnswer,
  lastQuizResult,
  onMarkWatched,
  onSubmitQuiz,
  onEditLesson,
  onToggleArchiveLesson,
  onOpenQuizBuilder,
}) {
  const { tr } = useLanguage();

  if (!lesson) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyPanel}>
          <Video size={30} />
          <p>
            {tr(
              "Select a lesson from the curriculum to watch or manage.",
              "Выберите урок в программе для просмотра или редактирования.",
            )}
          </p>
        </div>
      </div>
    );
  }

  if (isStudent && lesson.isLocked) {
    return (
      <div className={styles.panel}>
        <div className={styles.lockedBox}>
          <Lock size={28} />
          <h3>{tr("Lesson Locked", "Урок пока закрыт")}</h3>
          <p>
            {lesson.lockReason ||
              tr(
                "Pass the required quiz in the previous lesson to unlock this video lesson.",
                "Успешно пройдите квиз в предыдущем уроке, чтобы открыть этот урок.",
              )}
          </p>
        </div>
      </div>
    );
  }

  const embedUrl = lesson.externalVideoUrl
    ? buildEmbedVideoUrl(lesson.externalVideoUrl)
    : null;
  const safeHref = lesson.externalVideoUrl
    ? toSafeExternalUrl(lesson.externalVideoUrl)
    : null;
  const isCompleted = lesson.progress?.status === "COMPLETED";
  const quiz = lesson.quiz;

  return (
    <div className={styles.panel}>
      <div className={styles.lessonHeader}>
        <div>
          {breadcrumb && <div className={styles.breadcrumb}>{breadcrumb}</div>}
          <h2 className={styles.lessonTitle}>{lesson.title}</h2>
          {lesson.description && <p className={styles.lessonDesc}>{lesson.description}</p>}
        </div>

        <div className={styles.headerActions}>
          {isStudent && (
            <StatusBadge value={isCompleted ? "Completed" : "In Progress"} />
          )}
          {isStaff && (
            <>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => onEditLesson(lesson)}
              >
                <Pencil size={14} /> {tr("Edit Lesson", "Редактировать")}
              </button>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => onOpenQuizBuilder(lesson)}
              >
                <HelpCircle size={14} />{" "}
                {quiz ? tr("Edit Quiz", "Редактировать квиз") : tr("Add Quiz", "Добавить квиз")}
              </button>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                disabled={busy}
                onClick={() => onToggleArchiveLesson(lesson)}
              >
                <Archive size={14} />{" "}
                {lesson.archivedAt ? tr("Restore", "Восстановить") : tr("Archive", "В архив")}
              </button>
            </>
          )}
        </div>
      </div>

      {embedUrl ? (
        <div className={styles.videoFrameWrap}>
          <iframe
            src={embedUrl}
            title={lesson.title}
            className={styles.videoFrame}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      ) : null}

      <div className={styles.externalLinkRow}>
        <div>
          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.externalHref}
            >
              <ExternalLink size={14} /> {tr("Open external video link", "Открыть внешнее видео")}
            </a>
          )}
          {lesson.durationMinutes ? (
            <div className={styles.metaPill}>
              <Clock size={12} /> {lesson.durationMinutes} {tr("min", "мин")}
            </div>
          ) : null}
        </div>

        {isStudent && (
          <button
            type="button"
            className={adminStyles.primaryButton}
            disabled={busy}
            onClick={() => onMarkWatched(true)}
          >
            <CheckCircle2 size={14} />
            {isCompleted
              ? tr("Completed", "Пройдено")
              : quiz?.isRequired
                ? tr("Mark Video Watched", "Видео просмотрено")
                : tr("Mark Lesson Completed", "Завершить урок")}
          </button>
        )}
      </div>

      {quiz && Array.isArray(quiz.questions) && quiz.questions.length > 0 && (
        <section className={styles.quizSection}>
          <div className={styles.quizHeader}>
            <div>
              <h3 className={styles.quizTitle}>
                <Award size={17} color="var(--wise-purple-dot)" />
                {quiz.title}
              </h3>
              <div className={styles.quizMeta}>
                {tr("Passing score:", "Проходной балл:")} {quiz.passingScorePercent}%
                {quiz.maxAttempts ? ` · ${tr("Max attempts:", "Макс. попыток:")} ${quiz.maxAttempts}` : ""}
                {quiz.isRequired
                  ? ` · ${tr("Required to unlock next lesson", "Обязателен для перехода далее")}`
                  : ""}
              </div>
            </div>
            {lesson.progress?.passedQuizAt && <StatusBadge value="Passed" />}
          </div>

          {lastQuizResult && (
            <div
              className={`${styles.resultCallout} ${
                lastQuizResult.passed ? styles.resultPassed : styles.resultFailed
              }`}
            >
              {lastQuizResult.passed
                ? tr(
                    `Passed! Score: ${lastQuizResult.scorePercent}% (${lastQuizResult.correctCount}/${lastQuizResult.totalQuestions}). Next lesson unlocked.`,
                    `Квиз пройден! Результат: ${lastQuizResult.scorePercent}% (${lastQuizResult.correctCount}/${lastQuizResult.totalQuestions}). Следующий урок открыт.`,
                  )
                : tr(
                    `Not passed yet: ${lastQuizResult.scorePercent}% (required ${lastQuizResult.passingScorePercent}%). Review the lesson and try again.`,
                    `Порог не достигнут: ${lastQuizResult.scorePercent}% (нужно ${lastQuizResult.passingScorePercent}%). Повторите материал и попробуйте снова.`,
                  )}
            </div>
          )}

          {isStudent ? (
            <form onSubmit={onSubmitQuiz} className={styles.questionList}>
              {quiz.questions.map((q, qIdx) => (
                <div key={q.id} className={styles.questionBox}>
                  <div className={styles.questionPrompt}>
                    {qIdx + 1}. {q.prompt}
                  </div>
                  {(q.options || []).map((opt, optIdx) => (
                    <label key={optIdx} className={styles.optionLabel}>
                      <input
                        type="radio"
                        name={`quiz-q-${q.id}`}
                        checked={quizAnswers[q.id] === optIdx}
                        onChange={() => onSelectAnswer(q.id, optIdx)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              ))}
              <div>
                <button
                  type="submit"
                  className={adminStyles.primaryButton}
                  disabled={busy}
                >
                  {busy
                    ? tr("Submitting...", "Отправка...")
                    : tr("Submit Quiz Answers", "Отправить ответы")}
                </button>
              </div>
            </form>
          ) : (
            <div className={styles.questionList}>
              {quiz.questions.map((q, qIdx) => (
                <div key={q.id} className={styles.questionBox}>
                  <div className={styles.questionPrompt}>
                    {qIdx + 1}. {q.prompt}
                  </div>
                  {(q.options || []).map((opt, optIdx) => (
                    <div
                      key={optIdx}
                      className={`${styles.optionLabel} ${
                        optIdx === q.correctOptionIndex ? styles.optionCorrect : ""
                      }`}
                    >
                      <span>
                        {optIdx === q.correctOptionIndex ? "✓ " : "• "}
                        {opt}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
