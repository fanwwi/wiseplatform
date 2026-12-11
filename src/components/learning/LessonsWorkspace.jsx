"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  HelpCircle,
  Lock,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import styles from "../../app/admin/Admin.module.css";
import { StatusBadge } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import { learningApi } from "../../lib/services/learningApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import { formatDateTime } from "../../lib/formatters";
import { useAuth } from "../../app/providers/AuthProvider";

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
  const isStaff = role === "ADMIN" || role === "CURATOR";
  const isStudent = role === "STUDENT";

  const [tab, setTab] = useState("curriculum"); // "curriculum" | "reports"
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modules, setModules] = useState([]);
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

  // Reports state (staff)
  const [reports, setReports] = useState(null);
  const [reportFilter, setReportFilter] = useState({
    moduleId: "",
    status: "",
    search: "",
  });
  const [expandedStudentReport, setExpandedStudentReport] = useState(null);

  // Modals state (staff)
  const [moduleModal, setModuleModal] = useState(null); // { mode: 'create'|'edit', data }
  const [stageModal, setStageModal] = useState(null); // { mode: 'create'|'edit', moduleId, data }
  const [lessonModal, setLessonModal] = useState(null); // { mode: 'create'|'edit', stageId, data }
  const [quizModal, setQuizModal] = useState(null); // { lesson, form }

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
        err?.message || tr("Failed to load video lessons.", "Не удалось загрузить видеоуроки."),
      );
    } finally {
      setLoading(false);
    }
  }, [includeArchived, isStaff, isStudent, tr]);

  const loadCurriculum = useCallback(async () => {
    setLoading(true);
    await fetchCurriculum();
  }, [fetchCurriculum]);

  const fetchReports = useCallback(async () => {
    if (!isStaff) return;
    try {
      const data = await learningApi.getReports({
        ...(reportFilter.moduleId ? { moduleId: reportFilter.moduleId } : {}),
        ...(reportFilter.status ? { status: reportFilter.status } : {}),
      });
      setError("");
      setReports(data);
    } catch (err) {
      setError(
        err?.message || tr("Failed to load LMS reports.", "Не удалось загрузить отчёты."),
      );
    } finally {
      setLoading(false);
    }
  }, [isStaff, reportFilter.moduleId, reportFilter.status, tr]);

  const loadReports = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    await fetchReports();
  }, [fetchReports, isStaff]);

  useEffect(() => {
    let cancelled = false;
    async function initTab() {
      if (tab === "curriculum") {
        await Promise.resolve();
        if (!cancelled) await fetchCurriculum();
      } else if (tab === "reports" && isStaff) {
        await Promise.resolve();
        if (!cancelled) await fetchReports();
      }
    }
    initTab();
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
    if (!selectedLessonId || isSelectedLockedForStudent) {
      return;
    }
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
    loadDetail();
    return () => {
      active = false;
    };
  }, [selectedLessonId, isSelectedLockedForStudent, selectedSummaryLesson?.title, tr]);

  const activeLesson = isSelectedLockedForStudent
    ? selectedSummaryLesson
    : activeLessonDetail?.id === selectedLessonId
      ? activeLessonDetail
      : selectedSummaryLesson;

  // ---------------------------------------------------------------------------
  // Student actions
  // ---------------------------------------------------------------------------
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
              "Watch progress saved. Complete the quiz below to finish & unlock the next lesson.",
              "Прогресс сохранён. Пройдите квиз ниже, чтобы открыть следующий урок.",
            )
          : tr("Lesson marked completed!", "Урок отмечен как завершённый!"),
      );
      await loadCurriculum();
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
          "Пожалуйста, ответьте на все вопросы перед отправкой.",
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
              `Scored ${res.scorePercent}% (passing: ${res.passingScorePercent}%). Review and retry!`,
              `Результат ${res.scorePercent}% (нужно ${res.passingScorePercent}%). Попробуйте ещё раз!`,
            ),
      );
      await loadCurriculum();
    } catch (err) {
      setError(err?.message || tr("Quiz submission failed.", "Ошибка отправки квиза."));
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Staff authoring handlers
  // ---------------------------------------------------------------------------
  const saveModuleForm = async (e) => {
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
      await loadCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save module.", "Ошибка сохранения модуля."));
    } finally {
      setBusy(false);
    }
  };

  const saveStageForm = async (e) => {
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
        setNotice(tr("Stage created.", "Этап создан."));
      } else {
        await learningApi.updateStage(stageModal.id, {
          title: stageModal.title,
          description: stageModal.description,
        });
        setNotice(tr("Stage updated.", "Этап обновлён."));
      }
      setStageModal(null);
      await loadCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save stage.", "Ошибка сохранения этапа."));
    } finally {
      setBusy(false);
    }
  };

  const saveLessonForm = async (e) => {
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
      await loadCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to save video lesson.", "Ошибка сохранения урока."));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchiveLesson = async (lesson) => {
    setBusy(true);
    setError("");
    try {
      await learningApi.updateLesson(lesson.id, {
        archived: !lesson.archivedAt,
      });
      setNotice(
        lesson.archivedAt
          ? tr("Lesson restored.", "Урок восстановлен.")
          : tr("Lesson archived.", "Урок архивирован."),
      );
      await loadCurriculum();
    } catch (err) {
      setError(err?.message || tr("Failed to archive lesson.", "Ошибка архивирования урока."));
    } finally {
      setBusy(false);
    }
  };

  const handleReorderModules = async (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= modules.length) return;
    const swapped = swapPair(modules, idx, target);
    setBusy(true);
    try {
      await learningApi.reorderModules(swapped.map((m) => m.id));
      await loadCurriculum();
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
    const swapped = swapPair(list, idx, target);
    setBusy(true);
    try {
      await learningApi.reorderStages(mod.id, swapped.map((s) => s.id));
      await loadCurriculum();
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
    const swapped = swapPair(list, idx, target);
    setBusy(true);
    try {
      await learningApi.reorderLessons(stage.id, swapped.map((l) => l.id));
      await loadCurriculum();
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
          : [
              {
                prompt: "",
                options: ["", ""],
                correctOptionIndex: 0,
                explanation: "",
              },
            ],
    });
  };

  const saveQuizBuilder = async (e) => {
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
      await loadCurriculum();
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
      await loadReports();
    } catch (err) {
      setError(err?.message || tr("Could not reset attempts.", "Ошибка сброса попыток."));
    } finally {
      setBusy(false);
    }
  };

  const filteredReportStudents = useMemo(() => {
    const list = reports?.students || [];
    if (!reportFilter.search.trim()) return list;
    const q = reportFilter.search.toLowerCase();
    return list.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.studentEmail.toLowerCase().includes(q) ||
        (s.primaryCuratorName || "").toLowerCase().includes(q),
    );
  }, [reports, reportFilter.search]);

  const embedUrl = activeLesson?.externalVideoUrl
    ? buildEmbedVideoUrl(activeLesson.externalVideoUrl)
    : null;
  const safeExternalHref = activeLesson?.externalVideoUrl
    ? toSafeExternalUrl(activeLesson.externalVideoUrl)
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header & Controls */}
      <div
        className={styles.card}
        style={{
          padding: 18,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
            {tr("Video Lessons & Quizzes", "Видеоуроки и квизы")}
          </h2>
          <p className={styles.mutedText} style={{ margin: "4px 0 0", fontSize: 13 }}>
            {isStudent
              ? tr(
                  "Complete each video lesson and pass its required quiz to unlock the next lesson.",
                  "Смотрите видеоуроки и сдавайте обязательные квизы, чтобы открыть следующие уроки.",
                )
              : tr(
                  "Manage curriculum modules, stages, external video links, quizzes, and track student performance.",
                  "Управляйте модулями, этапами, внешними видеоссылками, квизами и отчётами успеваемости.",
                )}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {isStaff && (
            <>
              <button
                type="button"
                className={tab === "curriculum" ? styles.primaryBtn : styles.secondaryBtn}
                onClick={() => setTab("curriculum")}
              >
                <Video size={15} /> {tr("Curriculum", "Программа")}
              </button>
              <button
                type="button"
                className={tab === "reports" ? styles.primaryBtn : styles.secondaryBtn}
                onClick={() => setTab("reports")}
              >
                <Users size={15} /> {tr("Student Reports", "Отчёты по студентам")}
              </button>
              {tab === "curriculum" && (
                <>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 13,
                      cursor: "pointer",
                      padding: "0 6px",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={includeArchived}
                      onChange={(e) => setIncludeArchived(e.target.checked)}
                    />
                    {tr("Show archived", "Показать архив")}
                  </label>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    onClick={() =>
                      setModuleModal({
                        mode: "create",
                        title: "",
                        description: "",
                        isActive: true,
                      })
                    }
                  >
                    <Plus size={15} /> {tr("New Module", "Новый модуль")}
                  </button>
                </>
              )}
            </>
          )}
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={tab === "curriculum" ? loadCurriculum : loadReports}
            disabled={loading}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-success-bg)",
            color: "var(--wise-success-text)",
            border: "1px solid var(--wise-success-border)",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {notice}
        </div>
      )}

      {/* Student Personal Progress Banner */}
      {isStudent && myProgress?.summary && (
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>
              {tr("Lessons Completed", "Уроков завершено")}
            </span>
            <strong className={styles.statValue}>
              {myProgress.summary.completedLessons} / {myProgress.summary.totalLessons}
            </strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>
              {tr("Overall Progress", "Общий прогресс")}
            </span>
            <strong className={styles.statValue}>
              {myProgress.summary.completionPercent}%
            </strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>
              {tr("Quizzes Passed", "Квизов сдано")}
            </span>
            <strong className={styles.statValue}>
              {myProgress.summary.passedQuizzes} / {myProgress.summary.totalQuizzes}
            </strong>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statLabel}>
              {tr("Total Attempts", "Всего попыток")}
            </span>
            <strong className={styles.statValue}>
              {myProgress.summary.totalQuizAttempts}
            </strong>
          </div>
        </div>
      )}

      {/* CURRICULUM & LESSON PLAYER TAB */}
      {tab === "curriculum" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(260px, 360px) minmax(0, 1fr)",
            gap: 16,
            alignItems: "start",
          }}
        >
          {/* Left Syllabus Column */}
          <div className={styles.card} style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14, paddingBottom: 6, borderBottom: "1px solid var(--border-subtle)" }}>
              {tr("Course Syllabus", "Программа курса")}
            </div>

            {loading ? (
              <p className={styles.mutedText} style={{ fontSize: 13 }}>
                {tr("Loading curriculum...", "Загрузка программы...")}
              </p>
            ) : modules.length === 0 ? (
              <p className={styles.mutedText} style={{ fontSize: 13 }}>
                {tr("No learning modules available yet.", "Модули обучения ещё не добавлены.")}
              </p>
            ) : (
              modules.map((mod, mIdx) => {
                const isOpen = !!expandedModules[mod.id];
                return (
                  <div
                    key={mod.id}
                    style={{
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 10,
                      overflow: "hidden",
                      opacity: mod.archivedAt || !mod.isActive ? 0.65 : 1,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                        padding: "10px 10px",
                        background: "var(--surface-muted)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedModules((p) => ({ ...p, [mod.id]: !p[mod.id] }))
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "inherit",
                          fontWeight: 700,
                          fontSize: 13,
                          textAlign: "left",
                          flex: 1,
                        }}
                      >
                        {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        <span>{mod.title}</span>
                      </button>

                      {isStaff && (
                        <div style={{ display: "flex", gap: 2 }}>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            title={tr("Move up", "Вверх")}
                            disabled={busy || mIdx === 0}
                            onClick={() => handleReorderModules(mIdx, -1)}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            title={tr("Move down", "Вниз")}
                            disabled={busy || mIdx === modules.length - 1}
                            onClick={() => handleReorderModules(mIdx, 1)}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            title={tr("Edit module", "Редактировать модуль")}
                            onClick={() =>
                              setModuleModal({
                                mode: "edit",
                                id: mod.id,
                                title: mod.title,
                                description: mod.description || "",
                                isActive: mod.isActive,
                              })
                            }
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconBtn}
                            title={tr("Add stage", "Добавить этап")}
                            onClick={() =>
                              setStageModal({
                                mode: "create",
                                moduleId: mod.id,
                                title: "",
                                description: "",
                              })
                            }
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    {isOpen && (
                      <div style={{ padding: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                        {(mod.stages || []).length === 0 ? (
                          <div className={styles.mutedText} style={{ fontSize: 12, padding: 4 }}>
                            {tr("No stages yet.", "Этапов пока нет.")}
                          </div>
                        ) : (
                          (mod.stages || []).map((st, sIdx) => (
                            <div key={st.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  fontSize: 12,
                                  fontWeight: 600,
                                  padding: "2px 4px",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                <span>{st.title}</span>
                                {isStaff && (
                                  <div style={{ display: "flex", gap: 2 }}>
                                    <button
                                      type="button"
                                      className={styles.iconBtn}
                                      disabled={busy || sIdx === 0}
                                      onClick={() => handleReorderStages(mod, sIdx, -1)}
                                    >
                                      <ArrowUp size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.iconBtn}
                                      disabled={busy || sIdx === mod.stages.length - 1}
                                      onClick={() => handleReorderStages(mod, sIdx, 1)}
                                    >
                                      <ArrowDown size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.iconBtn}
                                      title={tr("Edit stage", "Редактировать этап")}
                                      onClick={() =>
                                        setStageModal({
                                          mode: "edit",
                                          id: st.id,
                                          moduleId: mod.id,
                                          title: st.title,
                                          description: st.description || "",
                                        })
                                      }
                                    >
                                      <Pencil size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.iconBtn}
                                      title={tr("Add video lesson", "Добавить урок")}
                                      onClick={() =>
                                        setLessonModal({
                                          mode: "create",
                                          stageId: st.id,
                                          title: "",
                                          description: "",
                                          externalVideoUrl: "",
                                          durationMinutes: "",
                                          isActive: true,
                                        })
                                      }
                                    >
                                      <Plus size={12} />
                                    </button>
                                  </div>
                                )}
                              </div>

                              {(st.lessons || []).map((lesson, lIdx) => {
                                const selected = lesson.id === selectedLessonId;
                                const isCompleted =
                                  lesson.progress?.status === "COMPLETED" ||
                                  Boolean(lesson.progress?.passedQuizAt);
                                return (
                                  <div
                                    key={lesson.id}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 6,
                                      padding: "7px 8px",
                                      borderRadius: 8,
                                      border: selected
                                        ? "1px solid var(--wise-info-border)"
                                        : "1px solid transparent",
                                      background: selected
                                        ? "var(--wise-info-bg)"
                                        : "transparent",
                                      opacity: lesson.archivedAt ? 0.55 : 1,
                                    }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setSelectedLessonId(lesson.id)}
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 7,
                                        background: "none",
                                        border: "none",
                                        cursor: "pointer",
                                        textAlign: "left",
                                        flex: 1,
                                        color: "inherit",
                                        fontSize: 13,
                                        fontWeight: selected ? 600 : 500,
                                      }}
                                    >
                                      {lesson.isLocked ? (
                                        <Lock size={14} color="var(--wise-warning-dot)" />
                                      ) : isCompleted ? (
                                        <CheckCircle2 size={14} color="var(--wise-success-dot)" />
                                      ) : (
                                        <PlayCircle size={14} color="var(--wise-info-dot)" />
                                      )}
                                      <span style={{ flex: 1 }}>{lesson.title}</span>
                                    </button>
                                    {isStaff && (
                                      <div style={{ display: "flex", gap: 2 }}>
                                        <button
                                          type="button"
                                          className={styles.iconBtn}
                                          disabled={busy || lIdx === 0}
                                          onClick={() => handleReorderLessons(st, lIdx, -1)}
                                        >
                                          <ArrowUp size={12} />
                                        </button>
                                        <button
                                          type="button"
                                          className={styles.iconBtn}
                                          disabled={busy || lIdx === st.lessons.length - 1}
                                          onClick={() => handleReorderLessons(st, lIdx, 1)}
                                        >
                                          <ArrowDown size={12} />
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Right Lesson Player & Quiz Column */}
          <div className={styles.card} style={{ padding: 20, minHeight: 420 }}>
            {!activeLesson ? (
              <div className={styles.mutedText} style={{ padding: 24, textAlign: "center" }}>
                {tr(
                  "Select a lesson from the syllabus to start.",
                  "Выберите видеоурок из программы слева.",
                )}
              </div>
            ) : activeLesson.isLocked && isStudent ? (
              <div style={{ padding: 28, textAlign: "center" }}>
                <Lock size={40} color="var(--wise-warning-dot)" style={{ marginBottom: 10 }} />
                <h3 style={{ margin: "0 0 8px" }}>
                  {tr("Lesson Locked", "Урок закрыт")}
                </h3>
                <p className={styles.mutedText} style={{ maxWidth: 460, margin: "0 auto" }}>
                  {activeLesson.lockReason ||
                    tr(
                      "You must complete the previous lesson and pass its required quiz before accessing this lesson.",
                      "Необходимо завершить предыдущий урок и успешно сдать обязательный квиз.",
                    )}
                </p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                {/* Lesson Header */}
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                  }}
                >
                  <div>
                    <div className={styles.mutedText} style={{ fontSize: 12, marginBottom: 4 }}>
                      {activeLesson.moduleTitle || activeLesson.stage?.module?.title} •{" "}
                      {activeLesson.stageTitle || activeLesson.stage?.title}
                    </div>
                    <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                      {activeLesson.title}
                    </h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, alignItems: "center" }}>
                      {activeLesson.durationMinutes && (
                        <span className={styles.mutedText} style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Clock size={13} /> {activeLesson.durationMinutes} min
                        </span>
                      )}
                      {activeLesson.progress?.status && (
                        <StatusBadge
                          status={activeLesson.progress.status}
                          label={activeLesson.progress.status.replace(/_/g, " ")}
                        />
                      )}
                      {activeLesson.archivedAt && (
                        <StatusBadge status="ARCHIVED" label={tr("Archived", "Архив")} />
                      )}
                    </div>
                  </div>

                  {isStaff && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() =>
                          setLessonModal({
                            mode: "edit",
                            id: activeLesson.id,
                            stageId: activeLesson.stageId,
                            title: activeLesson.title,
                            description: activeLesson.description || "",
                            externalVideoUrl: activeLesson.externalVideoUrl || "",
                            durationMinutes: activeLesson.durationMinutes || "",
                            isActive: activeLesson.isActive ?? true,
                          })
                        }
                      >
                        <Pencil size={14} /> {tr("Edit Lesson", "Редактировать")}
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => openQuizBuilder(activeLesson)}
                      >
                        <HelpCircle size={14} />{" "}
                        {activeLesson.quiz
                          ? tr("Edit Quiz", "Редактировать квиз")
                          : tr("Add Quiz", "Добавить квиз")}
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => toggleArchiveLesson(activeLesson)}
                        disabled={busy}
                      >
                        <Archive size={14} />{" "}
                        {activeLesson.archivedAt
                          ? tr("Restore", "Восстановить")
                          : tr("Archive", "В архив")}
                      </button>
                    </div>
                  )}
                </div>

                {/* External Video Player or External Link */}
                {embedUrl ? (
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      paddingTop: "56.25%",
                      borderRadius: 12,
                      overflow: "hidden",
                      border: "1px solid var(--border-subtle)",
                      background: "#000",
                    }}
                  >
                    <iframe
                      src={embedUrl}
                      title={activeLesson.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      style={{
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        border: 0,
                      }}
                    />
                  </div>
                ) : null}

                {safeExternalHref && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "12px 14px",
                      borderRadius: 10,
                      border: "1px solid var(--border-subtle)",
                      background: "var(--surface-muted)",
                    }}
                  >
                    <div style={{ fontSize: 13 }}>
                      <strong>{tr("External Video Link:", "Внешняя ссылка на видео:")}</strong>{" "}
                      <span className={styles.mutedText} style={{ wordBreak: "break-all" }}>
                        {safeExternalHref}
                      </span>
                    </div>
                    <a
                      href={safeExternalHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.secondaryBtn}
                      style={{ textDecoration: "none" }}
                    >
                      <ExternalLink size={14} /> {tr("Open Video", "Открыть видео")}
                    </a>
                  </div>
                )}

                {activeLesson.description && (
                  <div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
                    {activeLesson.description}
                  </div>
                )}

                {isStudent && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      disabled={busy}
                      onClick={() => handleMarkWatched(true)}
                    >
                      <CheckCircle2 size={15} />{" "}
                      {activeLesson.quiz?.isRequired
                        ? tr("Mark Video Watched", "Видео просмотрено")
                        : tr("Mark Lesson Completed", "Отметить урок завершённым")}
                    </button>
                  </div>
                )}

                {/* QUIZ BLOCK */}
                {activeLesson.quiz && (
                  <div
                    style={{
                      borderTop: "1px solid var(--border-subtle)",
                      paddingTop: 18,
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <div>
                        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                          <Award size={17} /> {activeLesson.quiz.title}
                        </h4>
                        <div className={styles.mutedText} style={{ fontSize: 12, marginTop: 3 }}>
                          {tr("Passing score:", "Проходной балл:")}{" "}
                          {activeLesson.quiz.passingScorePercent}% •{" "}
                          {activeLesson.quiz.isRequired
                            ? tr("Required to unlock next lesson", "Обязателен для следующего урока")
                            : tr("Optional check", "Необязательный")}
                          {activeLesson.quiz.maxAttempts != null &&
                            ` • ${tr("Max attempts:", "Макс. попыток:")} ${activeLesson.quiz.maxAttempts}`}
                        </div>
                      </div>
                      {activeLesson.quiz.studentStats?.bestScorePercent != null && (
                        <StatusBadge
                          status={activeLesson.quiz.studentStats.hasPassed ? "APPROVED" : "REVISION_REQUIRED"}
                          label={
                            activeLesson.quiz.studentStats.hasPassed
                              ? `${tr("Passed", "Сдан")} (${activeLesson.quiz.studentStats.bestScorePercent}%)`
                              : `${tr("Best:", "Лучший:")} ${activeLesson.quiz.studentStats.bestScorePercent}%`
                          }
                        />
                      )}
                    </div>

                    {activeLesson.quiz.description && (
                      <p className={styles.mutedText} style={{ margin: 0, fontSize: 13 }}>
                        {activeLesson.quiz.description}
                      </p>
                    )}

                    {/* Student Quiz Taking Form */}
                    {isStudent && (
                      <form onSubmit={handleSubmitQuiz} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                        {(activeLesson.quiz.questions || []).map((q, qIdx) => {
                          const fb = lastQuizResult?.questionFeedback?.find(
                            (f) => f.questionId === q.id,
                          );
                          return (
                            <div
                              key={q.id}
                              style={{
                                padding: 14,
                                borderRadius: 10,
                                border: "1px solid var(--border-subtle)",
                                background: "var(--surface-muted)",
                              }}
                            >
                              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>
                                {qIdx + 1}. {q.prompt}
                              </div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {(q.options || []).map((opt, optIdx) => (
                                  <label
                                    key={optIdx}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 8,
                                      fontSize: 13,
                                      cursor: "pointer",
                                      padding: "4px 6px",
                                      borderRadius: 6,
                                    }}
                                  >
                                    <input
                                      type="radio"
                                      name={`quiz-q-${q.id}`}
                                      checked={quizAnswers[q.id] === optIdx}
                                      onChange={() =>
                                        setQuizAnswers((prev) => ({
                                          ...prev,
                                          [q.id]: optIdx,
                                        }))
                                      }
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                              {fb && (
                                <div
                                  style={{
                                    marginTop: 8,
                                    fontSize: 12,
                                    fontWeight: 600,
                                    color: fb.isCorrect
                                      ? "var(--wise-success-text)"
                                      : "var(--wise-danger-text)",
                                  }}
                                >
                                  {fb.isCorrect
                                    ? tr("Correct", "Верно")
                                    : tr("Incorrect", "Неверно")}
                                  {fb.explanation ? ` — ${fb.explanation}` : ""}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        <div>
                          <button
                            type="submit"
                            className={styles.primaryBtn}
                            disabled={
                              busy ||
                              (activeLesson.quiz.studentStats?.attemptsRemaining === 0)
                            }
                          >
                            {activeLesson.quiz.studentStats?.hasPassed
                              ? tr("Retake Quiz", "Пересдать квиз")
                              : tr("Submit Quiz", "Отправить ответы")}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Staff Quiz Preview */}
                    {isStaff && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {(activeLesson.quiz.questions || []).map((q, qIdx) => (
                          <div
                            key={q.id}
                            style={{
                              padding: 12,
                              borderRadius: 8,
                              border: "1px solid var(--border-subtle)",
                              fontSize: 13,
                            }}
                          >
                            <div style={{ fontWeight: 600 }}>
                              {qIdx + 1}. {q.prompt}
                            </div>
                            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                              {(q.options || []).map((opt, idx) => (
                                <li
                                  key={idx}
                                  style={{
                                    fontWeight: idx === q.correctOptionIndex ? 700 : 400,
                                    color:
                                      idx === q.correctOptionIndex
                                        ? "var(--wise-success-text)"
                                        : "inherit",
                                  }}
                                >
                                  {opt}{" "}
                                  {idx === q.correctOptionIndex &&
                                    tr("(Correct)", "(Верный)")}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STAFF REPORTS TAB */}
      {tab === "reports" && isStaff && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {reports?.summary && (
            <div className={styles.statsGrid}>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>{tr("Students", "Студентов")}</span>
                <strong className={styles.statValue}>{reports.summary.totalStudents}</strong>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>
                  {tr("Avg Completion", "Средний прогресс")}
                </span>
                <strong className={styles.statValue}>
                  {reports.summary.averageCompletionPercent}%
                </strong>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>
                  {tr("Not Started", "Не приступили")}
                </span>
                <strong className={styles.statValue}>
                  {reports.summary.notStartedStudents}
                </strong>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>
                  {tr("Falling Behind", "Отстают")}
                </span>
                <strong className={styles.statValue}>
                  {reports.summary.fallingBehindStudents}
                </strong>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statLabel}>
                  {tr("Completed All", "Завершили всё")}
                </span>
                <strong className={styles.statValue}>
                  {reports.summary.completedStudents}
                </strong>
              </div>
            </div>
          )}

          {/* Filters */}
          <div
            className={styles.card}
            style={{ padding: 14, display: "flex", flexWrap: "wrap", gap: 10 }}
          >
            <input
              type="text"
              className={styles.input}
              style={{ maxWidth: 260 }}
              placeholder={tr("Search student or curator...", "Поиск студента или куратора...")}
              value={reportFilter.search}
              onChange={(e) =>
                setReportFilter((p) => ({ ...p, search: e.target.value }))
              }
            />
            <select
              className={styles.select}
              value={reportFilter.moduleId}
              onChange={(e) =>
                setReportFilter((p) => ({ ...p, moduleId: e.target.value }))
              }
            >
              <option value="">{tr("All Modules", "Все модули")}</option>
              {modules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <select
              className={styles.select}
              value={reportFilter.status}
              onChange={(e) =>
                setReportFilter((p) => ({ ...p, status: e.target.value }))
              }
            >
              <option value="">{tr("All Statuses", "Все статусы")}</option>
              <option value="COMPLETED">{tr("Completed", "Завершили")}</option>
              <option value="IN_PROGRESS">{tr("On Track", "В процессе")}</option>
              <option value="FALLING_BEHIND">{tr("Falling Behind", "Отстают")}</option>
              <option value="NOT_STARTED">{tr("Not Started", "Не начали")}</option>
            </select>
          </div>

          {/* Student Performance Table */}
          <div className={styles.card} style={{ padding: 16, overflowX: "auto" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
              {tr("Student Lesson & Quiz Progress", "Прогресс студентов по урокам и квизам")}
            </h3>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Primary Curator", "Куратор")}</th>
                  <th>{tr("Completed Lessons", "Уроки")}</th>
                  <th>{tr("Quizzes Passed", "Квизы")}</th>
                  <th>{tr("Attempts / Avg Score", "Попытки / Ср. балл")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th>{tr("Last Activity", "Активность")}</th>
                  <th>{tr("Details", "Детали")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredReportStudents.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 20 }}>
                      {tr("No student records match your filters.", "Нет данных по заданным фильтрам.")}
                    </td>
                  </tr>
                ) : (
                  filteredReportStudents.map((st) => (
                    <tr key={st.studentId}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{st.studentName}</div>
                        <div className={styles.mutedText} style={{ fontSize: 12 }}>
                          {st.studentEmail}
                        </div>
                      </td>
                      <td>{st.primaryCuratorName || "—"}</td>
                      <td>
                        {st.completedLessons} / {st.totalLessons} ({st.completionPercent}%)
                      </td>
                      <td>
                        {st.passedQuizzes} / {st.totalQuizzes}
                      </td>
                      <td>
                        {st.totalQuizAttempts}{" "}
                        {st.averageQuizScorePercent != null
                          ? `(${st.averageQuizScorePercent}%)`
                          : ""}
                      </td>
                      <td>
                        <StatusBadge
                          status={
                            st.statusCategory === "COMPLETED"
                              ? "COMPLETED"
                              : st.statusCategory === "FALLING_BEHIND"
                                ? "OVERDUE"
                                : st.statusCategory === "NOT_STARTED"
                                  ? "NOT_STARTED"
                                  : "IN_PROGRESS"
                          }
                          label={st.statusCategory.replace(/_/g, " ")}
                        />
                      </td>
                      <td>
                        {st.latestActivityAt
                          ? formatDateTime(st.latestActivityAt, timezone)
                          : "—"}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.secondaryBtn}
                          onClick={() => setExpandedStudentReport(st)}
                        >
                          {tr("Breakdown", "Разбор")}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Per-lesson stats table */}
          {reports?.lessons?.length > 0 && (
            <div className={styles.card} style={{ padding: 16, overflowX: "auto" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
                {tr("Lesson & Quiz Metrics", "Статистика по урокам и квизам")}
              </h3>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Lesson", "Урок")}</th>
                    <th>{tr("Started", "Начали")}</th>
                    <th>{tr("Completed", "Завершили")}</th>
                    <th>{tr("Quiz Attempts", "Попыток квиза")}</th>
                    <th>{tr("Quiz Pass Rate", "Процент сдачи")}</th>
                    <th>{tr("Avg Quiz Score", "Средний балл")}</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.lessons.map((l) => (
                    <tr key={l.lessonId}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{l.title}</div>
                        <div className={styles.mutedText} style={{ fontSize: 12 }}>
                          {l.moduleTitle} • {l.stageTitle}
                        </div>
                      </td>
                      <td>{l.startedCount}</td>
                      <td>{l.completedCount}</td>
                      <td>{l.hasQuiz ? l.attemptsCount : "—"}</td>
                      <td>
                        {l.passRatePercent != null ? `${l.passRatePercent}%` : "—"}
                      </td>
                      <td>
                        {l.averageScorePercent != null
                          ? `${l.averageScorePercent}%`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* STUDENT BREAKDOWN MODAL */}
      {expandedStudentReport && (
        <div className={styles.modalBackdrop} onClick={() => setExpandedStudentReport(null)}>
          <div
            className={styles.modalCard}
            style={{ maxWidth: 760, maxHeight: "88vh", overflowY: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>
                {expandedStudentReport.studentName} — {tr("Lesson Breakdown", "Детализация по урокам")}
              </h3>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setExpandedStudentReport(null)}
              >
                {tr("Close", "Закрыть")}
              </button>
            </div>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Lesson", "Урок")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th>{tr("Completed At", "Дата завершения")}</th>
                  <th>{tr("Quiz Attempts / Best", "Попытки / Лучший")}</th>
                  <th>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {(expandedStudentReport.lessonBreakdown || []).map((row) => {
                  const matchedLesson = modules
                    .flatMap((m) => (m.stages || []).flatMap((s) => s.lessons || []))
                    .find((l) => l.id === row.lessonId);
                  return (
                    <tr key={row.lessonId}>
                      <td>{row.lessonTitle}</td>
                      <td>
                        <StatusBadge
                          status={row.status}
                          label={row.status.replace(/_/g, " ")}
                        />
                      </td>
                      <td>
                        {row.completedAt
                          ? formatDateTime(row.completedAt, timezone)
                          : "—"}
                      </td>
                      <td>
                        {row.attemptsCount}{" "}
                        {row.bestScorePercent != null ? `(${row.bestScorePercent}%)` : ""}
                      </td>
                      <td>
                        {matchedLesson?.quiz?.id && row.attemptsCount > 0 ? (
                          <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={busy}
                            onClick={() =>
                              handleResetAttempts(
                                expandedStudentReport.studentId,
                                matchedLesson.quiz.id,
                              )
                            }
                          >
                            <RotateCcw size={13} /> {tr("Reset Attempts", "Сбросить")}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE MODAL */}
      {moduleModal && (
        <div className={styles.modalBackdrop} onClick={() => setModuleModal(null)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {moduleModal.mode === "create"
                ? tr("Create Learning Module", "Создать модуль")
                : tr("Edit Learning Module", "Редактировать модуль")}
            </h3>
            <form onSubmit={saveModuleForm} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className={styles.fieldLabel}>
                {tr("Title *", "Название *")}
                <input
                  type="text"
                  required
                  className={styles.input}
                  value={moduleModal.title}
                  onChange={(e) =>
                    setModuleModal((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                {tr("Description", "Описание")}
                <textarea
                  rows={3}
                  className={styles.textarea}
                  value={moduleModal.description}
                  onChange={(e) =>
                    setModuleModal((p) => ({ ...p, description: e.target.value }))
                  }
                />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={moduleModal.isActive}
                  onChange={(e) =>
                    setModuleModal((p) => ({ ...p, isActive: e.target.checked }))
                  }
                />
                {tr("Active (visible to students)", "Активен (виден студентам)")}
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setModuleModal(null)}
                >
                  {tr("Cancel", "Отмена")}
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {tr("Save", "Сохранить")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STAGE MODAL */}
      {stageModal && (
        <div className={styles.modalBackdrop} onClick={() => setStageModal(null)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {stageModal.mode === "create"
                ? tr("Create Stage", "Создать этап")
                : tr("Edit Stage", "Редактировать этап")}
            </h3>
            <form onSubmit={saveStageForm} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className={styles.fieldLabel}>
                {tr("Stage Title *", "Название этапа *")}
                <input
                  type="text"
                  required
                  className={styles.input}
                  value={stageModal.title}
                  onChange={(e) =>
                    setStageModal((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                {tr("Description", "Описание")}
                <textarea
                  rows={2}
                  className={styles.textarea}
                  value={stageModal.description}
                  onChange={(e) =>
                    setStageModal((p) => ({ ...p, description: e.target.value }))
                  }
                />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setStageModal(null)}
                >
                  {tr("Cancel", "Отмена")}
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {tr("Save", "Сохранить")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIDEO LESSON MODAL (EXTERNAL URL ONLY) */}
      {lessonModal && (
        <div className={styles.modalBackdrop} onClick={() => setLessonModal(null)}>
          <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {lessonModal.mode === "create"
                ? tr("Add Video Lesson", "Добавить видеоурок")
                : tr("Edit Video Lesson", "Редактировать видеоурок")}
            </h3>
            <form onSubmit={saveLessonForm} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className={styles.fieldLabel}>
                {tr("Lesson Title *", "Название урока *")}
                <input
                  type="text"
                  required
                  className={styles.input}
                  value={lessonModal.title}
                  onChange={(e) =>
                    setLessonModal((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                {tr(
                  "External Video URL * (YouTube, Vimeo, Loom, Google Drive, https://)",
                  "Внешняя ссылка на видео * (YouTube, Vimeo, Loom, https://)",
                )}
                <input
                  type="url"
                  required
                  placeholder="https://www.youtube.com/watch?v=..."
                  className={styles.input}
                  value={lessonModal.externalVideoUrl}
                  onChange={(e) =>
                    setLessonModal((p) => ({ ...p, externalVideoUrl: e.target.value }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                {tr("Duration (minutes)", "Длительность (минуты)")}
                <input
                  type="number"
                  min={1}
                  max={600}
                  className={styles.input}
                  value={lessonModal.durationMinutes}
                  onChange={(e) =>
                    setLessonModal((p) => ({ ...p, durationMinutes: e.target.value }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                {tr("Lesson Description", "Описание урока")}
                <textarea
                  rows={3}
                  className={styles.textarea}
                  value={lessonModal.description}
                  onChange={(e) =>
                    setLessonModal((p) => ({ ...p, description: e.target.value }))
                  }
                />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={lessonModal.isActive}
                  onChange={(e) =>
                    setLessonModal((p) => ({ ...p, isActive: e.target.checked }))
                  }
                />
                {tr("Active", "Активен")}
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setLessonModal(null)}
                >
                  {tr("Cancel", "Отмена")}
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {tr("Save Lesson", "Сохранить урок")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUIZ BUILDER MODAL */}
      {quizModal && (
        <div className={styles.modalBackdrop} onClick={() => setQuizModal(null)}>
          <div
            className={styles.modalCard}
            style={{ maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginTop: 0 }}>
              {tr("Quiz Builder —", "Конструктор квиза —")} {quizModal.lesson.title}
            </h3>
            <form onSubmit={saveQuizBuilder} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className={styles.fieldLabel}>
                {tr("Quiz Title *", "Название квиза *")}
                <input
                  type="text"
                  required
                  className={styles.input}
                  value={quizModal.title}
                  onChange={(e) =>
                    setQuizModal((p) => ({ ...p, title: e.target.value }))
                  }
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                <label className={styles.fieldLabel}>
                  {tr("Passing Score %", "Проходной %")}
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className={styles.input}
                    value={quizModal.passingScorePercent}
                    onChange={(e) =>
                      setQuizModal((p) => ({
                        ...p,
                        passingScorePercent: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  {tr("Max Attempts (blank = unlimited)", "Макс. попыток")}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    className={styles.input}
                    value={quizModal.maxAttempts}
                    onChange={(e) =>
                      setQuizModal((p) => ({ ...p, maxAttempts: e.target.value }))
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  {tr("Retry Cooldown (min)", "Пауза (мин)")}
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    className={styles.input}
                    value={quizModal.retryCooldownMinutes}
                    onChange={(e) =>
                      setQuizModal((p) => ({
                        ...p,
                        retryCooldownMinutes: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={quizModal.isRequired}
                  onChange={(e) =>
                    setQuizModal((p) => ({ ...p, isRequired: e.target.checked }))
                  }
                />
                {tr(
                  "Require passing this quiz before unlocking the next lesson",
                  "Требовать прохождение квиза перед следующим уроком",
                )}
              </label>

              {quizModal.questions.map((q, qIdx) => (
                <div
                  key={qIdx}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>
                      {tr("Question", "Вопрос")} #{qIdx + 1}
                    </strong>
                    {quizModal.questions.length > 1 && (
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() =>
                          setQuizModal((p) => ({
                            ...p,
                            questions: p.questions.filter((_, i) => i !== qIdx),
                          }))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    placeholder={tr("Question prompt...", "Текст вопроса...")}
                    className={styles.input}
                    value={q.prompt}
                    onChange={(e) =>
                      setQuizModal((p) => ({
                        ...p,
                        questions: p.questions.map((item, i) =>
                          i === qIdx ? { ...item, prompt: e.target.value } : item,
                        ),
                      }))
                    }
                  />
                  {q.options.map((opt, optIdx) => (
                    <div key={optIdx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="radio"
                        name={`correct-${qIdx}`}
                        checked={q.correctOptionIndex === optIdx}
                        onChange={() =>
                          setQuizModal((p) => ({
                            ...p,
                            questions: p.questions.map((item, i) =>
                              i === qIdx ? { ...item, correctOptionIndex: optIdx } : item,
                            ),
                          }))
                        }
                        title={tr("Mark as correct answer", "Отметить как верный")}
                      />
                      <input
                        type="text"
                        required
                        placeholder={`${tr("Option", "Вариант")} ${optIdx + 1}`}
                        className={styles.input}
                        value={opt}
                        onChange={(e) =>
                          setQuizModal((p) => ({
                            ...p,
                            questions: p.questions.map((item, i) =>
                              i === qIdx
                                ? {
                                    ...item,
                                    options: item.options.map((o, oi) =>
                                      oi === optIdx ? e.target.value : o,
                                    ),
                                  }
                                : item,
                            ),
                          }))
                        }
                      />
                    </div>
                  ))}
                  <div style={{ display: "flex", gap: 8 }}>
                    {q.options.length < 6 && (
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() =>
                          setQuizModal((p) => ({
                            ...p,
                            questions: p.questions.map((item, i) =>
                              i === qIdx
                                ? { ...item, options: [...item.options, ""] }
                                : item,
                            ),
                          }))
                        }
                      >
                        + {tr("Option", "Вариант")}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder={tr("Explanation shown after submission (optional)", "Пояснение (необязательно)")}
                    className={styles.input}
                    value={q.explanation}
                    onChange={(e) =>
                      setQuizModal((p) => ({
                        ...p,
                        questions: p.questions.map((item, i) =>
                          i === qIdx ? { ...item, explanation: e.target.value } : item,
                        ),
                      }))
                    }
                  />
                </div>
              ))}

              <div>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() =>
                    setQuizModal((p) => ({
                      ...p,
                      questions: [
                        ...p.questions,
                        {
                          prompt: "",
                          options: ["", ""],
                          correctOptionIndex: 0,
                          explanation: "",
                        },
                      ],
                    }))
                  }
                >
                  <Plus size={14} /> {tr("Add Question", "Добавить вопрос")}
                </button>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setQuizModal(null)}
                >
                  {tr("Cancel", "Отмена")}
                </button>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  {tr("Save Quiz", "Сохранить квиз")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
