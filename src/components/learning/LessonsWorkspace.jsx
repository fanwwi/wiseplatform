"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, BookOpen, Layers, PlayCircle, Plus, RefreshCw, ShieldCheck, Users } from "lucide-react";
import adminStyles from "../../app/admin/Admin.module.css";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { learningApi } from "../../lib/services/learningApi";
import { normalizeVideoInputUrl } from "../../lib/videoEmbed";
import ArchivedModulesPanel from "./components/ArchivedModulesPanel/ArchivedModulesPanel";
import AuthoringModals from "./components/AuthoringModals/AuthoringModals";
import CurriculumGroupsPanel from "./components/CurriculumGroupsPanel/CurriculumGroupsPanel";
import DeleteModuleModal from "./components/DeleteModuleModal/DeleteModuleModal";
import LearningReports from "./components/LearningReports/LearningReports";
import ModuleSidebar from "./components/ModuleSidebar/ModuleSidebar";
import StaffLearningAccessPanel from "./components/StaffLearningAccessPanel/StaffLearningAccessPanel";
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
  const isStaff = role === "ADMIN" || role === "CURATOR" || role === "MENTOR";
  const isStudent = role === "STUDENT";

  const [tab, setTab] = useState("curriculum"); // "curriculum" | "archived" | "groups" | "reports"
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modules, setModules] = useState([]);
  const [archivedModules, setArchivedModules] = useState([]);
  const [archivedModulesCount, setArchivedModulesCount] = useState(0);
  const [deleteModuleTarget, setDeleteModuleTarget] = useState(null);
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

  const curriculumReqRef = useRef(0);
  const reportsReqRef = useRef(0);
  const archivedReqRef = useRef(0);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  const fetchCurriculum = useCallback(async () => {
    const reqId = ++curriculumReqRef.current;
    try {
      const [modRes, progRes] = await Promise.all([
        learningApi.getModules({ includeArchived: isAdmin && includeArchived }),
        isStudent ? learningApi.getMyProgress() : Promise.resolve(null),
      ]);
      if (curriculumReqRef.current !== reqId) return;
      const modList = modRes?.modules || [];
      setError("");
      setModules(modList);
      if (typeof modRes?.archivedModulesCount === "number") {
        setArchivedModulesCount(modRes.archivedModulesCount);
      }
      setMyProgress(progRes);

      const urlParams =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : null;
      const requestedModuleId = urlParams?.get("moduleId") || null;
      const requestedLessonId = urlParams?.get("lessonId") || null;

      if (modList.length > 0) {
        setExpandedModules((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const preferredMod =
            requestedModuleId && modList.some((m) => m.id === requestedModuleId)
              ? requestedModuleId
              : modList[0].id;
          return { [preferredMod]: true };
        });
      }

      const flatLessons = modList.flatMap((m) =>
        (m.stages || []).flatMap((s) => s.lessons || []),
      );
      setSelectedLessonId((prevId) => {
        if (prevId && flatLessons.some((l) => l.id === prevId)) return prevId;
        if (
          requestedLessonId &&
          flatLessons.some((l) => l.id === requestedLessonId)
        ) {
          return requestedLessonId;
        }
        if (requestedModuleId) {
          const targetMod = modList.find((m) => m.id === requestedModuleId);
          const firstInMod = (targetMod?.stages || []).flatMap(
            (s) => s.lessons || [],
          )[0];
          if (firstInMod) return firstInMod.id;
        }
        const firstOpen = flatLessons.find((l) => !l.isLocked) || flatLessons[0];
        return firstOpen?.id || null;
      });
      if (flatLessons.length === 0) {
        setActiveLessonDetail(null);
      }
    } catch (err) {
      if (curriculumReqRef.current !== reqId) return;
      setError(
        err?.message || tr("Failed to load learning library.", "Не удалось загрузить видеоуроки."),
      );
    } finally {
      if (curriculumReqRef.current === reqId) setLoading(false);
    }
  }, [includeArchived, isAdmin, isStudent, tr]);

  const fetchReports = useCallback(async () => {
    if (!isStaff) return;
    const reqId = ++reportsReqRef.current;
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
      if (reportsReqRef.current !== reqId) return;
      setError("");
      setReports(data);
      if (curRes?.data) setCurators(curRes.data);
    } catch (err) {
      if (reportsReqRef.current !== reqId) return;
      setError(
        err?.message || tr("Failed to load learning reports.", "Не удалось загрузить отчёты."),
      );
    } finally {
      if (reportsReqRef.current === reqId) setLoading(false);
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

  const fetchArchivedModules = useCallback(async () => {
    if (!isStaff) return;
    const reqId = ++archivedReqRef.current;
    setLoading(true);
    try {
      const res = await learningApi.getModules({ archivedOnly: true });
      if (archivedReqRef.current !== reqId) return;
      const list = res?.modules || [];
      setArchivedModules(list);
      setArchivedModulesCount(
        typeof res?.archivedModulesCount === "number"
          ? res.archivedModulesCount
          : list.length,
      );
      setError("");
    } catch (err) {
      if (archivedReqRef.current !== reqId) return;
      setError(
        err?.message ||
          tr("Failed to load archived modules.", "Не удалось загрузить архивированные модули."),
      );
    } finally {
      if (archivedReqRef.current === reqId) setLoading(false);
    }
  }, [isStaff, tr]);

  useEffect(() => {
    let cancelled = false;
    async function initTab() {
      await Promise.resolve();
      if (cancelled) return;
      if (tab === "curriculum") await fetchCurriculum();
      else if (tab === "archived" && isStaff) await fetchArchivedModules();
      else if (tab === "reports" && isStaff) await fetchReports();
    }
    void initTab();
    return () => {
      cancelled = true;
    };
  }, [tab, fetchCurriculum, fetchArchivedModules, fetchReports, isStaff]);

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
  const activeLessonId = activeLesson?.id ?? null;
  const activeLessonDurationMinutes = activeLesson?.durationMinutes ?? null;
  const activeLessonQuizRequired = Boolean(activeLesson?.quiz?.isRequired);

  const handleRecordVideoProgress = useCallback(
    async (videoPart, opts = {}) => {
      if (!activeLessonId || !videoPart?.id) return false;
      const isSilent = Boolean(opts.silent);
      if (!isSilent) {
        setBusy(true);
        setError("");
      }
      try {
        const res = await learningApi.recordProgress(activeLessonId, {
          videoId: videoPart.id,
          watchedSeconds:
            opts.watchedSeconds ?? (videoPart.durationMinutes || activeLessonDurationMinutes || 5) * 60,
          markCompleted: Boolean(opts.markCompleted),
          ...(opts.completionSource ? { completionSource: opts.completionSource } : {}),
        });
        if (!isSilent && opts.markCompleted) {
          const vp = res?.videoProgress;
          if (vp?.allVideosCompleted && activeLessonQuizRequired) {
            setNotice(
              tr(
                "All video parts watched! The lesson quiz below is now unlocked.",
                "Все части видео просмотрены! Квиз ниже теперь открыт.",
              ),
            );
          } else if (vp?.allVideosCompleted) {
            setNotice(tr("All video parts watched. Lesson completed!", "Все видео просмотрены. Урок завершён!"));
          } else {
            setNotice(
              tr(
                `Video part watched (${vp?.completedParts ?? 1}/${vp?.totalParts ?? 1}). Next part unlocked.`,
                `Часть видео просмотрена (${vp?.completedParts ?? 1}/${vp?.totalParts ?? 1}). Следующая часть открыта.`,
              ),
            );
          }
        }
        // Reload both active lesson detail (for newly unlocked video parts & quiz questions) and curriculum
        const [detail] = await Promise.all([
          learningApi.getLesson(activeLessonId).catch(() => null),
          fetchCurriculum(),
        ]);
        if (detail) setActiveLessonDetail(detail);
        return true;
      } catch (err) {
        if (!isSilent) {
          setError(err?.message || tr("Could not save progress.", "Ошибка сохранения прогресса."));
        }
        return false;
      } finally {
        if (!isSilent) setBusy(false);
      }
    },
    [activeLessonDurationMinutes, activeLessonId, activeLessonQuizRequired, fetchCurriculum, tr],
  );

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
    const isAllStudents = moduleModal.accessMode === "ALL_STUDENTS";
    const groupIds = moduleModal.groupIds || [];
    const subgroupIds = moduleModal.subgroupIds || [];
    const studentIds = moduleModal.studentIds || [];

    if (
      moduleModal.mode === "create" &&
      !isAllStudents &&
      groupIds.length === 0 &&
      subgroupIds.length === 0 &&
      studentIds.length === 0
    ) {
      setError(
        tr(
          'Please configure access: select "All students" or at least one group, subgroup, or student.',
          'Настройте доступ: выберите «Все студенты» или хотя бы одну группу, подгруппу или студента.',
        ),
      );
      return;
    }

    setBusy(true);
    setError("");
    try {
      const payload = {
        title: moduleModal.title,
        description: moduleModal.description,
        isActive: moduleModal.isActive,
        accessMode: isAllStudents ? "ALL_STUDENTS" : "RESTRICTED",
        groupIds: isAllStudents ? [] : groupIds,
        subgroupIds: isAllStudents ? [] : subgroupIds,
        studentIds: isAllStudents ? [] : studentIds,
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
    setError("");
    try {
      if (mod.archivedAt) {
        await learningApi.restoreModule(mod.id);
        setNotice(tr(`Module "${mod.title}" restored with all lessons and progress.`, `Модуль «${mod.title}» восстановлен со всеми уроками и прогрессом.`));
      } else {
        await learningApi.updateModule(mod.id, { archived: true });
        setNotice(
          tr(
            `Module "${mod.title}" moved to Archived Modules. You can restore it anytime.`,
            `Модуль «${mod.title}» перенесён во вкладку «Архивированные модули». Его можно восстановить в любой момент.`,
          ),
        );
      }
      await Promise.all([
        fetchCurriculum(),
        tab === "archived" ? fetchArchivedModules() : Promise.resolve(),
      ]);
    } catch (err) {
      setError(err?.message || tr("Action failed.", "Ошибка."));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteModule = async (mod) => {
    if (!mod?.id) return;
    setBusy(true);
    setError("");
    try {
      await learningApi.deleteModule(mod.id);
      setDeleteModuleTarget(null);
      setNotice(
        tr(
          `Module "${mod.title}" permanently deleted.`,
          `Модуль «${mod.title}» удалён навсегда.`,
        ),
      );
      await Promise.all([
        fetchCurriculum(),
        tab === "archived" ? fetchArchivedModules() : Promise.resolve(),
      ]);
    } catch (err) {
      setError(err?.message || tr("Failed to delete module.", "Не удалось удалить модуль."));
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
    const rawVideos = Array.isArray(lessonModal.videos) ? lessonModal.videos : [];
    if (rawVideos.length === 0) {
      setError(
        tr(
          "Please add at least one external video link.",
          "Добавьте хотя бы одну внешнюю ссылку на видео.",
        ),
      );
      return;
    }

    const sanitizedVideos = [];
    for (let i = 0; i < rawVideos.length; i++) {
      const item = rawVideos[i];
      const safeUrl = normalizeVideoInputUrl(item.externalVideoUrl);
      if (!safeUrl) {
        setError(
          tr(
            `Video #${i + 1}: Please enter a valid Cloudflare Stream ID/URL or http(s) video URL.`,
            `Видео #${i + 1}: укажите корректный ID/URL Cloudflare Stream или http(s) ссылку на видео.`,
          ),
        );
        return;
      }
      sanitizedVideos.push({
        ...(item.id ? { id: item.id } : {}),
        title: item.title?.trim() || null,
        description: item.description?.trim() || null,
        externalVideoUrl: safeUrl,
        durationMinutes:
          item.durationMinutes !== "" &&
          item.durationMinutes !== null &&
          item.durationMinutes !== undefined
            ? Number(item.durationMinutes)
            : null,
        sortOrder: i,
      });
    }

    setBusy(true);
    setError("");
    try {
      const payload = {
        title: lessonModal.title,
        description: lessonModal.description,
        externalVideoUrl: sanitizedVideos[0].externalVideoUrl,
        videos: sanitizedVideos,
        durationMinutes:
          lessonModal.durationMinutes !== "" &&
          lessonModal.durationMinutes !== null &&
          lessonModal.durationMinutes !== undefined
            ? Number(lessonModal.durationMinutes)
            : undefined,
        isActive: lessonModal.isActive,
        ...(lessonModal.accessMode ? { accessMode: lessonModal.accessMode } : {}),
        ...(lessonModal.accessMode === "RESTRICTED"
          ? {
              groupIds: lessonModal.groupIds || [],
              subgroupIds: lessonModal.subgroupIds || [],
              studentIds: lessonModal.studentIds || [],
            }
          : {}),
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
        const refreshed = await learningApi.getLesson(lessonModal.id).catch(() => null);
        if (refreshed) setActiveLessonDetail(refreshed);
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
          {isAdmin && tab === "curriculum" && (
            <button
              type="button"
              className={adminStyles.primaryButton}
              disabled={busy}
              onClick={() =>
                setModuleModal({
                  mode: "create",
                  title: "",
                  description: "",
                  isActive: true,
                  accessMode: "RESTRICTED",
                  groupIds: [],
                  subgroupIds: [],
                  studentIds: [],
                  initialSelectedStudents: [],
                  hiddenStudentsCount: 0,
                })
              }
            >
              <Plus size={14} /> {tr("New Module", "Новый модуль")}
            </button>
          )}
          <button
            type="button"
            className={adminStyles.secondaryButton}
            disabled={loading}
            onClick={() => {
              if (tab === "curriculum") void fetchCurriculum();
              else if (tab === "archived") void fetchArchivedModules();
              else if (tab === "reports") void fetchReports();
            }}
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
            {isAdmin && (
              <button
                type="button"
                className={`${styles.tabBtn} ${tab === "staff-access" ? styles.tabBtnActive : ""}`}
                onClick={() => setTab("staff-access")}
              >
                <ShieldCheck size={14} /> {tr("Staff Access", "Доступ сотрудников")}
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                className={`${styles.tabBtn} ${tab === "archived" ? styles.tabBtnActive : ""}`}
                onClick={() => setTab("archived")}
              >
                <Archive size={14} /> {tr("Archived Modules", "Архивированные модули")}
                {archivedModulesCount > 0 && (
                  <span className={adminStyles.filterCount} style={{ marginLeft: 4 }}>
                    {archivedModulesCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "groups" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("groups")}
            >
              <Layers size={14} /> {tr("Groups & Access", "Группы и доступы")}
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "reports" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("reports")}
            >
              <Users size={14} /> {tr("Student Progress & Reports", "Отчёты по студентам")}
            </button>
          </div>
          {isAdmin && tab === "curriculum" && (
            <label className={styles.archiveToggle}>
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              {tr("Include archived in tree", "Показать архив в дереве")}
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
        !isAdmin && !loading && modules.length === 0 ? (
          <section className={adminStyles.panel}>
            <div className={adminStyles.emptyState} style={{ padding: "56px 24px" }}>
              <BookOpen size={36} />
              <h3>
                {tr(
                  "No learning modules available yet.",
                  "Учебные модули пока недоступны.",
                )}
              </h3>
              <p>
                {tr(
                  "Your administrator has not granted you access to any learning modules yet.",
                  "Администратор ещё не предоставил вам доступ ни к одному учебному модулю.",
                )}
              </p>
            </div>
          </section>
        ) : (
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
            isAdmin={isAdmin}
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
                accessMode: mod.access?.mode || mod.accessMode || "RESTRICTED",
                groupIds: mod.access?.groupIds || [],
                subgroupIds: mod.access?.subgroupIds || [],
                studentIds: mod.access?.studentIds || [],
                initialSelectedStudents: mod.access?.students || [],
                hiddenStudentsCount: mod.access?.hiddenStudentsCount || 0,
              })
            }
            onArchiveModule={handleArchiveModule}
            onDeleteModule={(mod) => setDeleteModuleTarget(mod)}
            onReorderModules={handleReorderModules}
            onCreateLesson={(stageId) =>
              setLessonModal({
                mode: "create",
                stageId,
                title: "",
                description: "",
                durationMinutes: "",
                isActive: true,
                accessMode: "INHERIT_MODULE",
                groupIds: [],
                subgroupIds: [],
                studentIds: [],
                initialSelectedStudents: [],
                hiddenStudentsCount: 0,
                videos: [
                  {
                    localKey: `vid-${Date.now()}`,
                    id: undefined,
                    title: "",
                    externalVideoUrl: "",
                    description: "",
                    durationMinutes: "",
                  },
                ],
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
            onRecordVideoProgress={handleRecordVideoProgress}
            onSubmitQuiz={handleSubmitQuiz}
            onEditLesson={(l) => {
              const existingVideos =
                Array.isArray(l.videos) && l.videos.length > 0
                  ? l.videos.map((v, idx) => ({
                      localKey: v.id || `vid-${idx}`,
                      id: v.id,
                      title: v.title || "",
                      externalVideoUrl: v.externalVideoUrl || "",
                      description: v.description || "",
                      durationMinutes: v.durationMinutes ?? "",
                    }))
                  : [
                      {
                        localKey: `vid-fallback`,
                        id: undefined,
                        title: "",
                        externalVideoUrl: l.externalVideoUrl || "",
                        description: "",
                        durationMinutes: l.durationMinutes ?? "",
                      },
                    ];
              setLessonModal({
                mode: "edit",
                id: l.id,
                stageId: l.stageId,
                title: l.title,
                description: l.description || "",
                durationMinutes: l.durationMinutes ?? "",
                isActive: l.isActive,
                accessMode: l.access?.mode || l.accessMode || "INHERIT_MODULE",
                groupIds: l.access?.groupIds || [],
                subgroupIds: l.access?.subgroupIds || [],
                studentIds: l.access?.studentIds || [],
                initialSelectedStudents: l.access?.students || [],
                hiddenStudentsCount: l.access?.hiddenStudentsCount || 0,
                videos: existingVideos,
              });
            }}
            onToggleArchiveLesson={handleToggleArchiveLesson}
            onOpenQuizBuilder={openQuizBuilder}
          />
        </div>
        )
      ) : tab === "staff-access" && isAdmin ? (
        <StaffLearningAccessPanel
          onAccessChanged={() => {
            void fetchCurriculum();
          }}
        />
      ) : tab === "archived" ? (
        <ArchivedModulesPanel
          archivedModules={archivedModules}
          loading={loading}
          busy={busy}
          isAdmin={isAdmin}
          onRestoreModule={handleArchiveModule}
          onRequestDeleteModule={(mod) => setDeleteModuleTarget(mod)}
        />
      ) : tab === "groups" ? (
        <CurriculumGroupsPanel
          role={role}
          onAccessChanged={() => {
            void fetchCurriculum();
          }}
        />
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

      <DeleteModuleModal
        moduleTarget={deleteModuleTarget}
        busy={busy}
        externalError={error}
        onConfirmDelete={handleConfirmDeleteModule}
        onClose={() => {
          setError("");
          setDeleteModuleTarget(null);
        }}
      />

      <AuthoringModals
        moduleModal={moduleModal}
        setModuleModal={(val) => {
          if (!val) setError("");
          setModuleModal(val);
        }}
        onSaveModule={handleSaveModule}
        stageModal={stageModal}
        setStageModal={(val) => {
          if (!val) setError("");
          setStageModal(val);
        }}
        onSaveStage={handleSaveStage}
        lessonModal={lessonModal}
        setLessonModal={(val) => {
          if (!val) setError("");
          setLessonModal(val);
        }}
        onSaveLesson={handleSaveLesson}
        quizModal={quizModal}
        setQuizModal={(val) => {
          if (!val) setError("");
          setQuizModal(val);
        }}
        onSaveQuiz={handleSaveQuiz}
        error={error}
        busy={busy}
      />
    </div>
  );
}
