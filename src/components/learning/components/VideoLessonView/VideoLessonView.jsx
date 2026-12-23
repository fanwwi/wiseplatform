"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  Archive,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Lock,
  Pencil,
  PlayCircle,
  ShieldCheck,
  Video,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import SecureVideoPlayer from "../SecureVideoPlayer/SecureVideoPlayer";
import SubtitleManager from "../SubtitleManager/SubtitleManager";
import styles from "./VideoLessonView.module.css";

export default function VideoLessonView({
  lesson,
  breadcrumb,
  isStaff,
  isStudent,
  busy,
  quizAnswers,
  onSelectAnswer,
  lastQuizResult,
  onRecordVideoProgress,
  onSubmitQuiz,
  onEditLesson,
  onToggleArchiveLesson,
  onOpenQuizBuilder,
  subtitleRefreshNonce = 0,
  onSubtitlesChanged,
}) {
  const { tr } = useLanguage();
  const startedPartsRef = useRef(new Set());
  const autoCompletedPartsRef = useRef(new Set());

  const videos = useMemo(() => {
    if (!lesson) return [];
    if (Array.isArray(lesson.videos) && lesson.videos.length > 0) {
      return lesson.videos;
    }
    if (lesson.hasVideo || lesson.externalVideoUrl) {
      return [
        {
          id: lesson.id,
          lessonId: lesson.id,
          title: null,
          description: null,
          hasVideo: true,
          durationMinutes: lesson.durationMinutes ?? null,
          sortOrder: 0,
          isLocked: Boolean(lesson.isLocked),
          progress: lesson.progress || { status: "NOT_STARTED", watchedSeconds: 0 },
        },
      ];
    }
    return [];
  }, [lesson]);

  const lessonId = lesson?.id ?? null;
  const lessonDurationMinutes = lesson?.durationMinutes ?? null;
  const defaultPartIdx =
    typeof lesson?.videoProgress?.currentPartIndex === "number"
      ? lesson.videoProgress.currentPartIndex
      : 0;

  const [partSelection, setPartSelection] = useState({ lessonId: null, idx: 0 });
  const [localSubtitleNonce, setLocalSubtitleNonce] = useState(0);
  const effectiveSubtitleNonce = subtitleRefreshNonce + localSubtitleNonce;
  const rawSelectedIdx =
    partSelection.lessonId === lessonId ? partSelection.idx : defaultPartIdx;
  const selectedPartIdx =
    videos.length > 0
      ? Math.max(0, Math.min(rawSelectedIdx, videos.length - 1))
      : 0;

  const selectPartIdx = useCallback(
    (next) => {
      setPartSelection((prev) => {
        const current = prev.lessonId === lessonId ? prev.idx : defaultPartIdx;
        const resolved = typeof next === "function" ? next(current) : next;
        return { lessonId, idx: resolved };
      });
    },
    [defaultPartIdx, lessonId],
  );

  const activePart = videos[selectedPartIdx] || videos[0] || null;
  const activePartCompleted = activePart?.progress?.status === "COMPLETED";

  const handlePlaybackStarted = useCallback(
    (meta) => {
      if (!isStudent || !lessonId || !activePart?.id || activePart.isLocked) return;
      const partKey = `${lessonId}:${activePart.id}`;
      if (startedPartsRef.current.has(partKey) || activePartCompleted) return;
      startedPartsRef.current.add(partKey);
      onRecordVideoProgress?.(activePart, {
        markCompleted: false,
        watchedSeconds: meta?.currentTime ?? 1,
        silent: true,
      });
    },
    [activePart, activePartCompleted, isStudent, lessonId, onRecordVideoProgress],
  );

  const handlePlaybackEnded = useCallback(
    (meta) => {
      if (!isStudent || !lessonId || !activePart?.id || activePart.isLocked) return;
      const partKey = `${lessonId}:${activePart.id}`;
      if (activePartCompleted || autoCompletedPartsRef.current.has(partKey)) return;
      autoCompletedPartsRef.current.add(partKey);
      onRecordVideoProgress?.(activePart, {
        markCompleted: true,
        completionSource: "PLAYER_ENDED",
        watchedSeconds:
          meta?.currentTime ?? (activePart.durationMinutes || lessonDurationMinutes || 5) * 60,
      });
    },
    [
      activePart,
      activePartCompleted,
      isStudent,
      lessonDurationMinutes,
      lessonId,
      onRecordVideoProgress,
    ],
  );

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

  const totalParts = videos.length;
  const completedParts =
    lesson.videoProgress?.completedParts ??
    videos.filter((v) => v.progress?.status === "COMPLETED").length;
  const allVideosCompleted =
    lesson.videoProgress?.allVideosCompleted ??
    (totalParts === 0 || completedParts >= totalParts);
  const quizUnlocked =
    !isStudent ||
    (lesson.videoProgress?.quizUnlocked ?? (allVideosCompleted || Boolean(lesson.progress?.passedQuizAt)));

  const isCompleted = lesson.progress?.status === "COMPLETED";
  const quiz = lesson.quiz;
  const nextPart = videos[selectedPartIdx + 1] || null;
  const canGoPrev = selectedPartIdx > 0;
  const canGoNext =
    selectedPartIdx < totalParts - 1 && (!isStudent || !nextPart?.isLocked);

  const activePartLabel = activePart?.title
    ? `${activePart.title}`
    : `${tr("Video", "Видео")} ${selectedPartIdx + 1}`;

  const handleConfirmPartWatched = async () => {
    if (!activePart) return;
    const saved = await onRecordVideoProgress?.(activePart, {
      markCompleted: true,
      completionSource: "STUDENT_CONFIRMED",
      watchedSeconds: (activePart.durationMinutes || lesson.durationMinutes || 5) * 60,
    });
    if (saved && selectedPartIdx < totalParts - 1) {
      selectPartIdx((prev) => Math.min(totalParts - 1, prev + 1));
    }
  };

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
            <StatusBadge
              value={
                isCompleted
                  ? "Completed"
                  : completedParts > 0 || lesson.progress?.status === "IN_PROGRESS"
                    ? "In Progress"
                    : "Not Started"
              }
            />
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

      {/* Part indicator & current video heading */}
      {totalParts > 0 && activePart && (
        <div className={styles.partBanner}>
          <div className={styles.partTitleGroup}>
            <span className={styles.partIndicator}>
              {tr("Part", "Часть")} {selectedPartIdx + 1} {tr("of", "из")} {totalParts}
            </span>
            <h3 className={styles.partHeading}>{activePartLabel}</h3>
          </div>
          {isStudent && (
            <span className={styles.partProgressMeta}>
              {completedParts}/{totalParts} {tr("parts watched", "частей просмотрено")}
            </span>
          )}
        </div>
      )}

      {/* Integrated Secure Video Player (short-lived backend playback authorization, no external links) */}
      {activePart && isStudent && activePart.isLocked ? (
        <div className={styles.lockedBox}>
          <Lock size={24} />
          <h3>{tr("Video Part Locked", "Часть видео закрыта")}</h3>
          <p>
            {activePart.lockReason ||
              tr(
                "Finish watching the previous video part to unlock this video.",
                "Завершите просмотр предыдущей части видео, чтобы открыть эту часть.",
              )}
          </p>
        </div>
      ) : activePart ? (
        <SecureVideoPlayer
          lessonId={lesson.id}
          videoId={activePart.id !== lesson.id ? activePart.id : undefined}
          title={`${lesson.title} — ${activePartLabel}`}
          isStudent={isStudent}
          isStaff={isStaff}
          subtitleRefreshNonce={effectiveSubtitleNonce}
          onPlaybackStarted={handlePlaybackStarted}
          onPlaybackEnded={handlePlaybackEnded}
        />
      ) : null}

      {activePart?.description && (
        <p className={styles.partDescription}>{activePart.description}</p>
      )}

      {/* Staff-only inline subtitle management panel for the active video */}
      {isStaff && activePart && (
        <div style={{ marginTop: 12, marginBottom: 12 }}>
          <SubtitleManager
            lessonId={lesson.id}
            videoId={activePart.id !== lesson.id ? activePart.id : null}
            videos={videos}
            refreshNonce={effectiveSubtitleNonce}
            onChanged={() => {
              setLocalSubtitleNonce((n) => n + 1);
              onSubtitlesChanged?.();
            }}
          />
        </div>
      )}

      {/* Playback metadata + Part completion + Prev/Next controls (zero external URLs exposed to students) */}
      {activePart && (
        <div className={styles.externalLinkRow}>
          <div className={styles.linkMetaGroup}>
            <span className={styles.metaPill}>
              <ShieldCheck size={13} />{" "}
              {tr("Protected WISE Player", "Защищённый плеер WISE")}
            </span>
            {(activePart.durationMinutes || (totalParts === 1 && lesson.durationMinutes)) ? (
              <span className={styles.metaPill}>
                <Clock size={12} />{" "}
                {activePart.durationMinutes || lesson.durationMinutes} {tr("min", "мин")}
              </span>
            ) : null}
          </div>

          <div className={styles.controlsBar}>
            {totalParts > 1 && (
              <div className={styles.navGroup}>
                <button
                  type="button"
                  className={adminStyles.secondaryButton}
                  disabled={!canGoPrev || busy}
                  onClick={() => selectPartIdx((idx) => Math.max(0, idx - 1))}
                >
                  <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                </button>
                <button
                  type="button"
                  className={adminStyles.secondaryButton}
                  disabled={!canGoNext || busy}
                  onClick={() =>
                    selectPartIdx((idx) => Math.min(totalParts - 1, idx + 1))
                  }
                  title={
                    isStudent && nextPart?.isLocked
                      ? tr(
                          "Complete the current video part to unlock the next video",
                          "Завершите текущую часть видео, чтобы открыть следующую",
                        )
                      : undefined
                  }
                >
                  {tr("Next", "Далее")} <ChevronRight size={14} />
                </button>
              </div>
            )}

            {isStudent && !activePart.isLocked && (
              <button
                type="button"
                className={adminStyles.primaryButton}
                disabled={busy || activePartCompleted}
                onClick={handleConfirmPartWatched}
              >
                <CheckCircle2 size={14} />
                {activePartCompleted
                  ? tr("Part Watched", "Просмотрено")
                  : totalParts > 1 && selectedPartIdx < totalParts - 1
                    ? tr(
                        `Mark Part ${selectedPartIdx + 1} Watched & Next`,
                        `Часть ${selectedPartIdx + 1} просмотрена и далее`,
                      )
                    : quiz?.isRequired
                      ? tr("Mark Video Watched", "Видео просмотрено")
                      : tr("Mark Watched & Complete", "Отметить просмотр")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sequential Video Parts List (shown when lesson has multiple parts) */}
      {totalParts > 1 && (
        <div className={styles.playlist}>
          <div className={styles.playlistTitle}>
            {tr("Lesson Video Parts", "Части видеоурока")} ({totalParts})
          </div>
          {videos.map((vid, idx) => {
            const partDone = vid.progress?.status === "COMPLETED";
            const partLocked = Boolean(isStudent && vid.isLocked);
            const isCurrent = idx === selectedPartIdx;
            const titleText = vid.title
              ? `${idx + 1}. ${vid.title} — ${tr("Video", "Видео")} ${idx + 1}`
              : `${idx + 1}. ${tr("Video", "Видео")} ${idx + 1}`;
            return (
              <button
                key={vid.id || idx}
                type="button"
                disabled={partLocked}
                onClick={() => selectPartIdx(idx)}
                className={`${styles.playlistItem} ${
                  isCurrent ? styles.playlistItemActive : ""
                } ${partLocked ? styles.playlistItemLocked : ""}`}
              >
                <span className={styles.playlistLeft}>
                  {partLocked ? (
                    <Lock size={14} color="var(--wise-muted-2)" />
                  ) : partDone ? (
                    <CheckCircle2 size={14} color="var(--wise-success-dot)" />
                  ) : (
                    <PlayCircle size={14} color="var(--wise-info-dot)" />
                  )}
                  <span className={styles.playlistLabel}>{titleText}</span>
                </span>
                <span className={styles.playlistRight}>
                  {vid.durationMinutes ? `${vid.durationMinutes} ${tr("min", "мин")}` : null}
                  {partDone
                    ? tr("Watched", "Просмотрено")
                    : partLocked
                      ? tr("Locked", "Закрыто")
                      : isCurrent
                        ? tr("Playing", "Текущее")
                        : tr("Ready", "Доступно")}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Lesson Quiz Section (belongs to the lesson, unlocked after all video parts) */}
      {quiz && (quiz.questionCount > 0 || (Array.isArray(quiz.questions) && quiz.questions.length > 0)) && (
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
            !quizUnlocked ? (
              <div className={styles.quizLockedCallout}>
                <Lock size={16} />
                <span>
                  {tr(
                    `Complete all ${totalParts} video part(s) to unlock this quiz (${completedParts}/${totalParts} watched).`,
                    `Завершите просмотр всех ${totalParts} частей видео, чтобы открыть квиз (${completedParts}/${totalParts} просмотрено).`,
                  )}
                </span>
              </div>
            ) : (
              <form onSubmit={onSubmitQuiz} className={styles.questionList}>
                {(quiz.questions || []).map((q, qIdx) => (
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
            )
          ) : (
            <div className={styles.questionList}>
              {(quiz.questions || []).map((q, qIdx) => (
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
