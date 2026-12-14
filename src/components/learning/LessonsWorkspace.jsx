"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PlayCircle, Plus, RefreshCw, Users } from "lucide-react";
import adminStyles from "../../app/admin/Admin.module.css";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { learningApi } from "../../lib/services/learningApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import AuthoringModals from "./components/AuthoringModals/AuthoringModals";
import LearningReports from "./components/LearningReports/LearningReports";
import ModuleSidebar from "./components/ModuleSidebar/ModuleSidebar";
import VideoLessonView from "./components/VideoLessonView/VideoLessonView";
import styles from "./LessonsWorkspace.module.css";

function swapPair(list, idxA, idxB) {
  const copy = [...list];
  const tmp = copy[idxA];
  copy[idxA] = copy[idxB];
  copy[idxB] = tmp;
  return copy;
}

export default function LessonsWorkspace({ role = "STUDENT" }) {
  const { tr } = useLanguage();
  const { user } = useAuth();
  const timezone = user?.timezone || "UTC";
  const isAdmin = role === "ADMIN";
  const isStaff = role === "ADMIN" || role === "CURATOR";
  const isStudent = role === "STUDENT";

  const [tab, setTab] = useState("curriculum"); // "curriculum" | "reports"
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modules, setModules] = useState([]);
  const [curators, setCurators] = useState([]);
  const [myProgress, setMyProgress] = useState(null);
  const [selectedLessonId, setSelectedLessonId] = useState(null);
  const [activeLessonDetail, setActiveLessonDetail] = useState(null);
  const [expandedModules, setExpandedModules] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Student quiz state
  const [quizAnswers, setQuizAnswers] = useState({});
  const [lastQuizResult, setLastQuizResult] = useState(null);

  // Staff reports state
  const [reports, setReports] = useState(null);
  const [reportFilter, setReportFilter] = useState({
    moduleId: "",
    stageId: "",
    lessonId: "",
    curatorId: "",
    status: "",
    search: "",
  });
  const [expandedStudentReport, setExpandedStudentReport] = useState(null);

  // Authoring modals
  const [moduleModal, setModuleModal] = useState(null);
  const [stageModal, setStageModal] = useState(null);
  const [lessonModal, setLessonModal] = useState(null);
  const [quizModal, setQuizModal] = useState(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  const fetchCurriculum = useCallback(async () => {
    try {
      const [modRes, progRes] = await Promise.all([
        learningApi.getModules({ includeArchived: isStaff && includeArchived }),
        isStudent ? learningApi.getMyProgress() : Promise.resolve(null),
      ]);
      const modList = modRes?.modules || [];
      setError("");
      setModules(modList);
      setMyProgress(progRes);

      if (modList.length > 0) {
        setExpandedModules((prev) =>
          Object.keys(prev).length === 0 ? { [modList[0].id]: true } : prev,
        );
      }

      const flatLessons = modList.flatMap((m) =>
        (m.stages || []).flatMap((s) => s.lessons || []),
      );
      setSelectedLessonId((prevId) => {
        if (prevId && flatLessons.some((l) => l.id === prevId)) return prevId;
        const firstOpen = flatLessons.find((l) => !l.isLocked) || flatLessons[0];
        return firstOpen?.id || null;
      });
    } catch (err) {
      setError(
        err?.message || tr("Failed to load learning library.", "Не удалось загрузить видеоуроки."),
      );
    } finally {
      setLoading(false);
    }
  }, [includeArchived, isStaff, isStudent, tr]);

  const fetchReports = useCallback(async () => {
    if (!isStaff) return;
    try {
      const [data, curRes] = await Promise.all([
        learningApi.getReports({
          ...(reportFilter.moduleId ? { moduleId: reportFilter.moduleId } : {}),
          ...(reportFilter.stageId ? { stageId: reportFilter.stageId } : {}),
          ...(reportFilter.lessonId ? { lessonId: reportFilter.lessonId } : {}),
          ...(isAdmin && reportFilter.curatorId
            ? { curatorId: reportFilter.curatorId }
            : {}),
          ...(reportFilter.status ? { status: reportFilter.status } : {}),
        }),
        isAdmin && curators.length === 0
          ? curatorsApi.list({ limit: 100 }).catch(() => ({ data: [] }))
          : Promise.resolve(null),
      ]);
      setError("");
      setReports(data);
      if (curRes?.data) setCurators(curRes.data);
    } catch (err) {
      setError(
        err?.message || tr("Failed to load learning reports.", "Не удалось загрузить отчёты."),
      );
    } finally {
      setLoading(false);
    }
  }, [
    curators.length,
    isAdmin,
    isStaff,
    reportFilter.curatorId,
    reportFilter.lessonId,
    reportFilter.moduleId,
    reportFilter.stageId,
    reportFilter.status,
    tr,
  ]);

  useEffect(() => {
    let cancelled = false;
    async function initTab() {
      await Promise.resolve();
      if (cancelled) return;
      if (tab === "curriculum") await fetchCurriculum();
      else if (tab === "reports" && isStaff) await fetchReports();
    }
    void initTab();
    return () => {
      cancelled = true;
    };
  }, [tab, fetchCurriculum, fetchReports, isStaff]);

  const flatLessonMap = useMemo(() => {
    const entries = [];
    for (const m of modules) {
      for (const s of m.stages || []) {
        for (const l of s.lessons || []) {
          entries.push({ ...l, stageTitle: s.title, moduleTitle: m.title });
        }
      }
    }
    return entries;
  }, [modules]);

  const selectedSummaryLesson =
    flatLessonMap.find((l) => l.id === selectedLessonId) || null;
  const isSelectedLockedForStudent = Boolean(
    isStudent && selectedSummaryLesson?.isLocked,
  );

  useEffect(() => {
    if (!selectedLessonId || isSelectedLockedForStudent) return;
    let active = true;
    async function loadDetail() {
      try {
        const detail = await learningApi.getLesson(selectedLessonId);
        if (!active) return;
        setActiveLessonDetail(detail);
        setQuizAnswers({});
        setLastQuizResult(null);
      } catch (err) {
        if (!active) return;
        setActiveLessonDetail({
          id: selectedLessonId,
          title: selectedSummaryLesson?.title || tr("Locked Lesson", "Закрытый урок"),
          isLocked: true,
          lockReason: err?.message,
        });
      }
    }
    void loadDetail();
    return () => {
      active = false;
    };
  }, [selectedLessonId, isSelectedLockedForStudent, selectedSummaryLesson?.title, tr]);

  const activeLesson = isSelectedLockedForStudent
    ? selectedSummaryLesson
    : activeLessonDetail?.id === selectedLessonId
      ? activeLessonDetail
      : selectedSummaryLesson;

  const breadcrumb = selectedSummaryLesson
    ? `${selectedSummaryLesson.moduleTitle} / ${selectedSummaryLesson.stageTitle}`
    : "";

  // Student actions
  const handleMarkWatched = async (markCompleted = true) => {
    if (!activeLesson?.id) return;
    setBusy(true);
    setError("");
    try {
      await learningApi.recordProgress(activeLesson.id, {
        watchedSeconds: (activeLesson.durationMinutes || 10) * 60,
        markCompleted,
      });
      setNotice(
        activeLesson.quiz?.isRequired
          ? tr(
              "Watch progress saved. Pass the quiz below to unlock the next lesson.",
              "Прогресс сохранён. Пройдите квиз ниже, чтобы открыть следующий урок.",
            )
          : tr("Lesson marked completed!", "Урок отмечен как завершённый!"),
      );
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Could not save progress.", "Ошибка сохранения прогресса."));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitQuiz = async (e) => {
    e.preventDefault();
    if (!activeLesson?.quiz?.id) return;
    const questions = activeLesson.quiz.questions || [];
    const answers = questions.map((q) => quizAnswers[q.id]);
    if (answers.some((a) => a === undefined || a === null)) {
      setError(
        tr(
          "Please answer every question before submitting.",
          "Ответьте на все вопросы перед отправкой.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await learningApi.submitQuizAttempt(activeLesson.quiz.id, answers);
      setLastQuizResult(res);
      setNotice(
        res.passed
          ? tr(
              `Quiz passed (${res.scorePercent}%)! Next lesson unlocked.`,
              `Квиз пройден (${res.scorePercent}%)! Следующий урок открыт.`,
            )
          : tr(
              `Scored ${res.scorePercent}% (passing: ${res.passingScorePercent}%). Try again after review.`,
              `Результат ${res.scorePercent}% (проходной: ${res.passingScorePercent}%). Попробуйте ещё раз.`,
            ),
      );
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Quiz submission failed.", "Ошибка отправки квиза."));
    } finally {
      setBusy(false);
    }
  };

  // Staff authoring handlers
  const handleSaveModule = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        title: moduleModal.title,
        description: moduleModal.description,
        isActive: moduleModal.isActive,
      };
      if (moduleModal.mode === "create") {
        await learningApi.createModule(payload);
        setNotice(tr("Learning module created.", "Модуль создан."));
      } else {
        await learningApi.updateModule(moduleModal.id, payload);
        setNotice(tr("Learning module updated.", "Модуль обновлён."));
      }
      setModuleModal(null);
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save module.", "Ошибка сохранения модуля."));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveModule = async (mod) => {
    setBusy(true);
    try {
      await learningApi.updateModule(mod.id, { archived: !mod.archivedAt });
      setNotice(mod.archivedAt ? tr("Module restored.", "Модуль восстановлен.") : tr("Module archived.", "Модуль архивирован."));
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Action failed.", "Ошибка."));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStage = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (stageModal.mode === "create") {
        await learningApi.createStage({
          moduleId: stageModal.moduleId,
          title: stageModal.title,
          description: stageModal.description,
        });
        setNotice(tr("Stage created.", "Раздел создан."));
      } else {
        await learningApi.updateStage(stageModal.id, {
          title: stageModal.title,
          description: stageModal.description,
        });
        setNotice(tr("Stage updated.", "Раздел обновлён."));
      }
      setStageModal(null);
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save stage.", "Ошибка сохранения раздела."));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveStage = async (stage) => {
    setBusy(true);
    try {
      await learningApi.updateStage(stage.id, { archived: !stage.archivedAt });
      setNotice(stage.archivedAt ? tr("Stage restored.", "Раздел восстановлен.") : tr("Stage archived.", "Раздел архивирован."));
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Action failed.", "Ошибка."));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLesson = async (e) => {
    e.preventDefault();
    const safeUrl = toSafeExternalUrl(lessonModal.externalVideoUrl);
    if (!safeUrl) {
      setError(
        tr(
          "Please enter a valid external http:// or https:// video URL.",
          "Укажите корректную внешнюю http:// или https:// ссылку на видео.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = {
        title: lessonModal.title,
        description: lessonModal.description,
        externalVideoUrl: safeUrl,
        durationMinutes: lessonModal.durationMinutes
          ? Number(lessonModal.durationMinutes)
          : undefined,
        isActive: lessonModal.isActive,
      };
      if (lessonModal.mode === "create") {
        const created = await learningApi.createLesson({
          stageId: lessonModal.stageId,
          ...payload,
        });
        setSelectedLessonId(created.id);
        setNotice(tr("Video lesson added.", "Видеоурок добавлен."));
      } else {
        await learningApi.updateLesson(lessonModal.id, payload);
        setNotice(tr("Video lesson updated.", "Видеоурок обновлён."));
      }
      setLessonModal(null);
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save video lesson.", "Ошибка сохранения урока."));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleArchiveLesson = async (lesson) => {
    setBusy(true);
    try {
      await learningApi.updateLesson(lesson.id, { archived: !lesson.archivedAt });
      setNotice(lesson.archivedAt ? tr("Lesson restored.", "Урок восстановлен.") : tr("Lesson archived.", "Урок архивирован."));
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to archive lesson.", "Ошибка архивирования урока."));
    } finally {
      setBusy(false);
    }
  };

  const handleReorderModules = async (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= modules.length) return;
    setBusy(true);
    try {
      await learningApi.reorderModules(swapPair(modules, idx, target).map((m) => m.id));
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Reorder failed.", "Ошибка сортировки."));
    } finally {
      setBusy(false);
    }
  };

  const handleReorderStages = async (mod, idx, dir) => {
    const list = mod.stages || [];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    setBusy(true);
    try {
      await learningApi.reorderStages(mod.id, swapPair(list, idx, target).map((s) => s.id));
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Reorder failed.", "Ошибка сортировки."));
    } finally {
      setBusy(false);
    }
  };

  const handleReorderLessons = async (stage, idx, dir) => {
    const list = stage.lessons || [];
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    setBusy(true);
    try {
      await learningApi.reorderLessons(stage.id, swapPair(list, idx, target).map((l) => l.id));
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Reorder failed.", "Ошибка сортировки."));
    } finally {
      setBusy(false);
    }
  };

  const openQuizBuilder = (lesson) => {
    const existing = lesson.quiz;
    setQuizModal({
      lesson,
      title: existing?.title || `${lesson.title} Quiz`,
      description: existing?.description || "",
      passingScorePercent: existing?.passingScorePercent ?? 70,
      maxAttempts: existing?.maxAttempts ?? "",
      retryCooldownMinutes: existing?.retryCooldownMinutes ?? 0,
      isRequired: existing?.isRequired ?? true,
      questions:
        existing?.questions?.length > 0
          ? existing.questions.map((q) => ({
              prompt: q.prompt,
              options: Array.isArray(q.options) && q.options.length >= 2 ? q.options : ["", ""],
              correctOptionIndex: q.correctOptionIndex ?? 0,
              explanation: q.explanation || "",
            }))
          : [{ prompt: "", options: ["", ""], correctOptionIndex: 0, explanation: "" }],
    });
  };

  const handleSaveQuiz = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const cleanQuestions = quizModal.questions.map((q, idx) => ({
        prompt: q.prompt.trim(),
        options: q.options.map((o) => o.trim()).filter(Boolean),
        correctOptionIndex: Number(q.correctOptionIndex),
        explanation: q.explanation?.trim() || null,
        sortOrder: idx,
      }));
      await learningApi.upsertQuiz(quizModal.lesson.id, {
        title: quizModal.title.trim(),
        description: quizModal.description?.trim() || null,
        passingScorePercent: Number(quizModal.passingScorePercent) || 70,
        maxAttempts:
          quizModal.maxAttempts === "" || quizModal.maxAttempts === null
            ? null
            : Number(quizModal.maxAttempts),
        retryCooldownMinutes: Number(quizModal.retryCooldownMinutes) || 0,
        isRequired: Boolean(quizModal.isRequired),
        questions: cleanQuestions,
      });
      setNotice(tr("Lesson quiz saved.", "Квиз урока сохранён."));
      setQuizModal(null);
      await fetchCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save quiz.", "Ошибка сохранения квиза."));
    } finally {
      setBusy(false);
    }
  };

  const handleResetAttempts = async (studentId, quizId) => {
    if (!quizId) return;
    setBusy(true);
    try {
      await learningApi.resetStudentAttempts(studentId, quizId);
      setNotice(tr("Student quiz attempts reset.", "Попытки квиза сброшены."));
      await fetchReports();
    } catch (err) {
      setError(err?.message || tr("Could not reset attempts.", "Ошибка сброса попыток."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{tr("Learning Library", "Библиотека видеоуроков")}</h1>
          <p className={styles.subtitle}>
            {isStaff
              ? tr(
                  "Organize modules, stages, external video lessons, and sequential quizzes.",
                  "Управляйте модулями, разделами, видеоуроками по ссылкам и квизами с последовательным открытием.",
                )
              : tr(
                  "Watch structured admissions video lessons and pass each quiz to unlock the next lesson.",
                  "Смотрите видеоуроки и проходите квизы, чтобы открывать следующие уроки.",
                )}
          </p>
        </div>

        <div className={styles.actions}>
          {isStaff && tab === "curriculum" && (
            <button
              type="button"
              className={adminStyles.primaryButton}
              disabled={busy}
              onClick={() =>
                setModuleModal({ mode: "create", title: "", description: "", isActive: true })
              }
            >
              <Plus size={14} /> {tr("New Module", "Новый модуль")}
            </button>
          )}
          <button
            type="button"
            className={adminStyles.secondaryButton}
            disabled={loading}
            onClick={() => (tab === "curriculum" ? fetchCurriculum() : fetchReports())}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
        </div>
      </header>

      {isStaff && (
        <div className={styles.tabsBar}>
          <div className={styles.tabGroup}>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "curriculum" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("curriculum")}
            >
              <PlayCircle size={14} /> {tr("Curriculum", "Программа")}
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "reports" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("reports")}
            >
              <Users size={14} /> {tr("Student Progress & Reports", "Отчёты по студентам")}
            </button>
          </div>
          {tab === "curriculum" && (
            <label className={styles.archiveToggle}>
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              {tr("Show archived", "Показать архив")}
            </label>
          )}
        </div>
      )}

      {isStudent && myProgress && (
        <div className={styles.progressStrip}>
          <strong>
            {tr("Course Progress:", "Прогресс курса:")} {myProgress.completedLessons}/
            {myProgress.totalLessons} ({myProgress.completionPercent}%)
          </strong>
          <div className={styles.progressTrack}>
            <div
              className={styles.progressFill}
              style={{ width: `${Math.min(100, myProgress.completionPercent || 0)}%` }}
            />
          </div>
          <span>
            {tr("Quizzes passed:", "Квизов пройдено:")} {myProgress.passedQuizzes}
          </span>
        </div>
      )}

      {notice && <div className={styles.noticeBanner}>{notice}</div>}
      {error && <div className={styles.errorBanner}>{error}</div>}

      {tab === "curriculum" ? (
        <div className={styles.curriculumGrid}>
          <ModuleSidebar
            modules={modules}
            expandedModules={expandedModules}
            onToggleModule={(id) =>
              setExpandedModules((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            selectedLessonId={selectedLessonId}
            onSelectLesson={(id) => setSelectedLessonId(id)}
            isStaff={isStaff}
            busy={busy}
            onCreateStage={(moduleId) =>
              setStageModal({ mode: "create", moduleId, title: "", description: "" })
            }
            onEditModule={(mod) =>
              setModuleModal({
                mode: "edit",
                id: mod.id,
                title: mod.title,
                description: mod.description || "",
                isActive: mod.isActive,
              })
            }
            onArchiveModule={handleArchiveModule}
            onReorderModules={handleReorderModules}
            onCreateLesson={(stageId) =>
              setLessonModal({
                mode: "create",
                stageId,
                title: "",
                description: "",
                externalVideoUrl: "",
                durationMinutes: "",
                isActive: true,
              })
            }
            onEditStage={(moduleId, stage) =>
              setStageModal({
                mode: "edit",
                id: stage.id,
                moduleId,
                title: stage.title,
                description: stage.description || "",
              })
            }
            onArchiveStage={handleArchiveStage}
            onReorderStages={handleReorderStages}
            onReorderLessons={handleReorderLessons}
          />

          <VideoLessonView
            lesson={activeLesson}
            breadcrumb={breadcrumb}
            isStaff={isStaff}
            isStudent={isStudent}
            busy={busy}
            quizAnswers={quizAnswers}
            onSelectAnswer={(qId, optIdx) =>
              setQuizAnswers((prev) => ({ ...prev, [qId]: optIdx }))
            }
            lastQuizResult={lastQuizResult}
            onMarkWatched={handleMarkWatched}
            onSubmitQuiz={handleSubmitQuiz}
            onEditLesson={(l) =>
              setLessonModal({
                mode: "edit",
                id: l.id,
                stageId: l.stageId,
                title: l.title,
                description: l.description || "",
                externalVideoUrl: l.externalVideoUrl || "",
                durationMinutes: l.durationMinutes ?? "",
                isActive: l.isActive,
              })
            }
            onToggleArchiveLesson={handleToggleArchiveLesson}
            onOpenQuizBuilder={openQuizBuilder}
          />
        </div>
      ) : (
        <LearningReports
          role={role}
          modules={modules}
          curators={curators}
          reports={reports}
          filter={reportFilter}
          onChangeFilter={setReportFilter}
          expandedStudentId={expandedStudentReport}
          onToggleStudent={(id) =>
            setExpandedStudentReport((prev) => (prev === id ? null : id))
          }
          onResetAttempts={handleResetAttempts}
          busy={busy}
          timezone={timezone}
        />
      )}

      <AuthoringModals
        moduleModal={moduleModal}
        setModuleModal={setModuleModal}
        onSaveModule={handleSaveModule}
        stageModal={stageModal}
        setStageModal={setStageModal}
        onSaveStage={handleSaveStage}
        lessonModal={lessonModal}
        setLessonModal={setLessonModal}
        onSaveLesson={handleSaveLesson}
        quizModal={quizModal}
        setQuizModal={setQuizModal}
        onSaveQuiz={handleSaveQuiz}
        busy={busy}
      />
    </div>
  );
}
