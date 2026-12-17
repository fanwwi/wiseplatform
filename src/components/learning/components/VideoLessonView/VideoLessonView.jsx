"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  HelpCircle,
  Lock,
  Pencil,
  PlayCircle,
  Video,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { StatusBadge } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { parseVideoPlayerMessage, parseVideoUrl } from "../../../../lib/videoEmbed";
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
}) {
  const { tr } = useLanguage();
  const iframeRef = useRef(null);
  const startedPartsRef = useRef(new Set());
  const autoCompletedPartsRef = useRef(new Set());

  const videos = useMemo(() => {
    if (!lesson) return [];
    if (Array.isArray(lesson.videos) && lesson.videos.length > 0) {
      return lesson.videos;
    }
    if (lesson.externalVideoUrl) {
      return [
        {
          id: lesson.id,
          lessonId: lesson.id,
          title: null,
          description: null,
          externalVideoUrl: lesson.externalVideoUrl,
          durationMinutes: lesson.durationMinutes ?? null,
          sortOrder: 0,
          isLocked: Boolean(lesson.isLocked),
          progress: lesson.progress || { status: "NOT_STARTED", watchedSeconds: 0 },
        },
      ];
    }
    return [];
  }, [lesson]);

  const [selectedPartIdx, setSelectedPartIdx] = useState(0);
  const lastLessonIdRef = useRef(null);

  // Sync active part index cleanly when switching lessons
  useEffect(() => {
    if (!lesson?.id) return;
    if (lastLessonIdRef.current !== lesson.id) {
      lastLessonIdRef.current = lesson.id;
      const defaultIdx =
        typeof lesson.videoProgress?.currentPartIndex === "number"
          ? lesson.videoProgress.currentPartIndex
          : 0;
      setSelectedPartIdx(Math.max(0, Math.min(defaultIdx, Math.max(0, videos.length - 1))));
    } else if (selectedPartIdx >= videos.length && videos.length > 0) {
      setSelectedPartIdx(videos.length - 1);
    }
  }, [lesson?.id, lesson?.videoProgress?.currentPartIndex, selectedPartIdx, videos.length]);

  const activePart = videos[selectedPartIdx] || videos[0] || null;
  const activePartCompleted = activePart?.progress?.status === "COMPLETED";

  const clientOrigin =
    typeof window !== "undefined" ? window.location.origin : null;

  const parsedActiveVideo = useMemo(() => {
    if (!activePart?.externalVideoUrl) return null;
    return parseVideoUrl(activePart.externalVideoUrl, clientOrigin);
  }, [activePart?.externalVideoUrl, clientOrigin]);

  // Listen to verified-origin postMessage events from YouTube / Vimeo embeds
  useEffect(() => {
    if (!isStudent || !lesson?.id || !activePart?.id || activePart.isLocked) {
      return undefined;
    }
    const partId = activePart.id;
    const partKey = `${lesson.id}:${partId}`;

    const handleMessage = (event) => {
      const msg = parseVideoPlayerMessage(event.origin, event.data);
      if (!msg) return;

      if (msg.type === "PLAYING" && !startedPartsRef.current.has(partKey) && !activePartCompleted) {
        startedPartsRef.current.add(partKey);
        onRecordVideoProgress?.(activePart, {
          markCompleted: false,
          watchedSeconds: msg.currentTime ?? 1,
          silent: true,
        });
      } else if (
        msg.type === "ENDED" &&
        !activePartCompleted &&
        !autoCompletedPartsRef.current.has(partKey)
      ) {
        autoCompletedPartsRef.current.add(partKey);
        onRecordVideoProgress?.(activePart, {
          markCompleted: true,
          completionSource: "PLAYER_ENDED",
          watchedSeconds:
            msg.currentTime ?? (activePart.durationMinutes || lesson.durationMinutes || 5) * 60,
        });
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [
    activePart,
    activePartCompleted,
    isStudent,
    lesson?.durationMinutes,
    lesson?.id,
    onRecordVideoProgress,
  ]);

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
      setSelectedPartIdx((prev) => Math.min(totalParts - 1, prev + 1));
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

      {/* Video Player */}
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
      ) : parsedActiveVideo?.embedUrl ? (
        <div className={styles.videoFrameWrap}>
          <iframe
            ref={iframeRef}
            key={`${activePart.id}-${parsedActiveVideo.embedUrl}`}
            src={parsedActiveVideo.embedUrl}
            title={`${lesson.title} — ${activePartLabel}`}
            className={styles.videoFrame}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              // Subscribe to Vimeo / YouTube player postMessage events when supported
              if (parsedActiveVideo.provider === "vimeo" && iframeRef.current?.contentWindow) {
                try {
                  iframeRef.current.contentWindow.postMessage(
                    JSON.stringify({ method: "addEventListener", value: "finish" }),
                    "https://player.vimeo.com",
                  );
                  iframeRef.current.contentWindow.postMessage(
                    JSON.stringify({ method: "addEventListener", value: "play" }),
                    "https://player.vimeo.com",
                  );
                } catch {
                  // Ignore cross-origin messaging errors
                }
              } else if (
                parsedActiveVideo.provider === "youtube" &&
                iframeRef.current?.contentWindow
              ) {
                try {
                  iframeRef.current.contentWindow.postMessage(
                    JSON.stringify({ event: "listening" }),
                    "https://www.youtube-nocookie.com",
                  );
                } catch {
                  // Ignore cross-origin messaging errors
                }
              }
            }}
          />
        </div>
      ) : parsedActiveVideo?.safeUrl ? (
        <div className={styles.externalVideoCard}>
          <p className={styles.partDescription}>
            {tr(
              "This video is hosted on an external provider that opens in a new tab. After watching, confirm completion below.",
              "Это видео размещено на внешнем ресурсе и открывается в новой вкладке. После просмотра подтвердите завершение ниже.",
            )}
          </p>
          <a
            href={parsedActiveVideo.safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={adminStyles.primaryButton}
          >
            <ExternalLink size={14} /> {tr("Open Video in New Tab", "Открыть видео в новой вкладке")}
          </a>
        </div>
      ) : null}

      {activePart?.description && (
        <p className={styles.partDescription}>{activePart.description}</p>
      )}

      {/* External link + Part completion + Prev/Next controls */}
      {activePart && (
        <div className={styles.externalLinkRow}>
          <div className={styles.linkMetaGroup}>
            {parsedActiveVideo?.safeUrl && (
              <a
                href={parsedActiveVideo.safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.externalHref}
              >
                <ExternalLink size={14} /> {tr("Open external video link", "Открыть внешнее видео")}
              </a>
            )}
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
                  onClick={() => setSelectedPartIdx((idx) => Math.max(0, idx - 1))}
                >
                  <ChevronLeft size={14} /> {tr("Previous", "Назад")}
                </button>
                <button
                  type="button"
                  className={adminStyles.secondaryButton}
                  disabled={!canGoNext || busy}
                  onClick={() =>
                    setSelectedPartIdx((idx) => Math.min(totalParts - 1, idx + 1))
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
                onClick={() => setSelectedPartIdx(idx)}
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
