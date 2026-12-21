"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  GraduationCap,
  History,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
import { useLanguage } from "../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import {
  ACTIVITY_CATEGORY_OPTIONS,
  EXAM_CATEGORY_OPTIONS,
  EXAM_RESULT_STATUS_OPTIONS,
  EXAM_SCORE_FORMAT_OPTIONS,
  PREDEFINED_EXAM_PRESETS,
  VERIFICATION_STATUS_OPTIONS,
  buildExamHeadlineItems,
} from "../../lib/apiMappers";
import { academicProfileApi } from "../../lib/services/academicProfileApi";
import { documentsApi } from "../../lib/services/documentsApi";

/**
 * Reusable live Academic Profile panel connected to /api/v1/students/:studentId/academic.
 * Enforces RBAC per mode:
 * - "admin" | "primary-curator": full read/write + record/test verification
 * - "student": read/write own academic fields, schools, records, test scores, activities (NO verification fields)
 * - "secondary-curator": strictly read-only (no mutation controls)
 */
export default function AcademicProfilePanel({
  studentId,
  mode = "admin",
  readOnly = false,
  onUpdated,
}) {
  const { tr } = useLanguage();
  const isReadOnly = readOnly || mode === "secondary-curator";
  const canWrite =
    !isReadOnly &&
    (mode === "admin" || mode === "primary-curator" || mode === "mentor" || mode === "student");
  const canVerify =
    !isReadOnly && (mode === "admin" || mode === "primary-curator" || mode === "mentor");

  const [profile, setProfile] = useState(null);
  const [studentDocs, setStudentDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Summary edit modal
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [summaryForm, setSummaryForm] = useState({
    gpa: "",
    gradingScale: "",
    satScore: "",
    actScore: "",
    ieltsScore: "",
    toeflScore: "",
    intendedMajorsText: "",
    academicSummary: "",
  });

  // School modal
  const [schoolModal, setSchoolModal] = useState(null); // { editing: null | school }
  const [schoolForm, setSchoolForm] = useState({
    name: "",
    location: "",
    years: "",
    curriculum: "",
    isCurrent: true,
    gpa: "",
    notes: "",
  });

  // Academic record modal
  const [recordModal, setRecordModal] = useState(null);
  const [recordForm, setRecordForm] = useState({
    term: "",
    academicYear: "",
    gpa: "",
    gradingScale: "",
    classRank: "",
    notes: "",
    verificationStatus: "PENDING",
    changeReason: "",
  });
  const [historyModal, setHistoryModal] = useState(null); // { record, items, loading }

  // Flexible Examination modal & filter
  const [examFilter, setExamFilter] = useState("ALL"); // "ALL" | "COMPLETED" | "PLANNED"
  const [scoreModal, setScoreModal] = useState(null);
  const [scoreForm, setScoreForm] = useState({
    examPreset: "SAT",
    testType: "SAT",
    name: "SAT",
    customExamName: "",
    examCategory: "Academic Entrance",
    score: "",
    maxScore: "1600",
    scoreFormat: "Numerical",
    testDate: "",
    registrationDate: "",
    resultStatus: "COMPLETED",
    reportUrl: "",
    documentId: "",
    notes: "",
    targetScore: "",
    testCenter: "",
    registrationId: "",
    isVerified: false,
  });

  // Activity modal
  const [activityModal, setActivityModal] = useState(null);
  const [activityForm, setActivityForm] = useState({
    category: "EXTRACURRICULAR",
    title: "",
    organization: "",
    role: "",
    period: "",
    hoursPerWeek: "",
    weeksPerYear: "",
    recognitionLevel: "",
    impact: "",
    externalUrl: "",
  });

  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const [data, docs] = await Promise.all([
          academicProfileApi.getFullProfile(studentId, {
            signal: controller.signal,
          }),
          documentsApi
            .listByStudent(studentId, { signal: controller.signal })
            .catch(() => []),
        ]);
        if (!active || controller.signal.aborted) return;
        setProfile(data);
        setStudentDocs(Array.isArray(docs) ? docs : []);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr(
                "Failed to load academic profile.",
                "Не удалось загрузить академический профиль.",
              ),
        );
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [studentId, reloadTick, tr]);

  function notifyChange(message) {
    setFeedback({ type: "success", text: message });
    reload();
    if (typeof onUpdated === "function") onUpdated();
  }

  // --- Summary handlers ---
  function openSummaryEdit() {
    if (!profile || !canWrite) return;
    setModalError("");
    setSummaryForm({
      gpa: profile.gpa || "",
      gradingScale: profile.gradingScale || "",
      satScore: profile.satScore || "",
      actScore: profile.actScore || "",
      ieltsScore: profile.ieltsScore || "",
      toeflScore: profile.toeflScore || "",
      intendedMajorsText: (profile.intendedMajors || []).join(", "),
      academicSummary: profile.academicSummary || "",
    });
    setShowSummaryModal(true);
  }

  async function saveSummary(e) {
    e.preventDefault();
    setSaving(true);
    setModalError("");
    try {
      const intendedMajors = summaryForm.intendedMajorsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await academicProfileApi.updateProfile(studentId, {
        gpa: summaryForm.gpa,
        gradingScale: summaryForm.gradingScale,
        satScore: summaryForm.satScore,
        actScore: summaryForm.actScore,
        ieltsScore: summaryForm.ieltsScore,
        toeflScore: summaryForm.toeflScore,
        intendedMajors,
        academicSummary: summaryForm.academicSummary,
      });
      setShowSummaryModal(false);
      notifyChange(
        tr("Academic profile updated.", "Академический профиль обновлён."),
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Update failed.", "Ошибка обновления."));
    } finally {
      setSaving(false);
    }
  }

  // --- School handlers ---
  function openSchoolModal(school = null) {
    setModalError("");
    setSchoolForm({
      name: school?.name || "",
      location: school?.location || "",
      years: school?.years || "",
      curriculum: school?.curriculum || "",
      isCurrent: school ? Boolean(school.isCurrent) : true,
      gpa: school?.gpa || "",
      notes: school?.notes || "",
    });
    setSchoolModal({ editing: school });
  }

  async function saveSchool(e) {
    e.preventDefault();
    if (!schoolForm.name.trim()) return;
    setSaving(true);
    setModalError("");
    try {
      if (schoolModal?.editing) {
        await academicProfileApi.updateSchool(
          studentId,
          schoolModal.editing.id,
          schoolForm,
        );
      } else {
        await academicProfileApi.addSchool(studentId, schoolForm);
      }
      setSchoolModal(null);
      notifyChange(tr("School history saved.", "История обучения сохранена."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not save school.", "Ошибка сохранения школы."));
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveSchool(school) {
    try {
      await academicProfileApi.archiveSchool(studentId, school.id);
      notifyChange(tr(`Archived school "${school.name}".`, `Школа «${school.name}» архивирована.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  // --- Academic Record handlers ---
  function openRecordModal(record = null) {
    setModalError("");
    setRecordForm({
      term: record?.term || "",
      academicYear: record?.academicYear || "",
      gpa: record?.gpa || "",
      gradingScale: record?.gradingScale || profile?.gradingScale || "",
      classRank: record?.classRank || "",
      notes: record?.notes || "",
      verificationStatus: record?.rawVerificationStatus || "PENDING",
      changeReason: "",
    });
    setRecordModal({ editing: record });
  }

  async function saveRecord(e) {
    e.preventDefault();
    if (!recordForm.term.trim() || !recordForm.gpa.trim()) return;
    setSaving(true);
    setModalError("");
    try {
      if (recordModal?.editing) {
        const verificationChanged =
          recordForm.verificationStatus !== recordModal.editing.rawVerificationStatus;
        await academicProfileApi.updateRecord(
          studentId,
          recordModal.editing.id,
          recordForm,
          { allowVerification: canVerify && verificationChanged },
        );
      } else {
        await academicProfileApi.addRecord(studentId, recordForm, {
          allowVerification: canVerify,
        });
      }
      setRecordModal(null);
      notifyChange(tr("Academic record saved.", "Академическая запись сохранена."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not save record.", "Ошибка сохранения записи."));
    } finally {
      setSaving(false);
    }
  }

  async function openRecordHistory(record) {
    setHistoryModal({ record, items: record.history || [], loading: true });
    try {
      const items = await academicProfileApi.getRecordHistory(studentId, record.id);
      setHistoryModal({ record, items, loading: false });
    } catch {
      setHistoryModal({ record, items: record.history || [], loading: false });
    }
  }

  async function handleArchiveRecord(record) {
    try {
      await academicProfileApi.archiveRecord(studentId, record.id);
      notifyChange(tr(`Archived record "${record.term}".`, `Запись «${record.term}» архивирована.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  // --- Flexible Examination handlers ---
  function findPresetForScore(score) {
    if (!score) return PREDEFINED_EXAM_PRESETS[0];
    const nameLower = String(score.name || "").trim().toLowerCase();
    const byName = PREDEFINED_EXAM_PRESETS.find(
      (p) =>
        p.key !== "CUSTOM" &&
        (p.label.toLowerCase() === nameLower || p.key.toLowerCase() === nameLower),
    );
    if (byName) return byName;
    if (score.testType && score.testType !== "OTHER") {
      const byType = PREDEFINED_EXAM_PRESETS.find(
        (p) => p.testType === score.testType && p.key !== "CUSTOM",
      );
      if (byType) return byType;
    }
    return PREDEFINED_EXAM_PRESETS.find((p) => p.key === "CUSTOM");
  }

  function handleExamPresetChange(presetKey) {
    const preset =
      PREDEFINED_EXAM_PRESETS.find((p) => p.key === presetKey) ||
      PREDEFINED_EXAM_PRESETS[PREDEFINED_EXAM_PRESETS.length - 1];
    const isCustom = preset.key === "CUSTOM";
    setScoreForm((p) => ({
      ...p,
      examPreset: preset.key,
      testType: preset.testType,
      name: isCustom ? p.customExamName || "" : preset.label,
      examCategory: preset.category || p.examCategory,
      scoreFormat: preset.scoreFormat || p.scoreFormat,
      maxScore: isCustom ? p.maxScore : preset.maxScore,
    }));
  }

  function openScoreModal(score = null) {
    setModalError("");
    const preset = findPresetForScore(score);
    const isCustom = preset?.key === "CUSTOM";
    const extra = score?.additionalDetails || {};
    setScoreForm({
      examPreset: score ? preset?.key || "CUSTOM" : "IELTS",
      testType: score?.testType || "IELTS",
      name: score?.name || "IELTS",
      customExamName: score && isCustom ? score.name || "" : "",
      examCategory:
        score?.examCategory || (score ? preset?.category || "Other" : "Language Proficiency"),
      score: score?.score || "",
      maxScore: score?.maxScore ?? (score ? "" : "9.0"),
      scoreFormat:
        score?.scoreFormat || (score ? preset?.scoreFormat || "Custom" : "Band Score"),
      testDate: score?.testDate || "",
      registrationDate: score?.registrationDate || "",
      resultStatus: score?.rawResultStatus || "COMPLETED",
      reportUrl: score?.reportUrl || "",
      documentId: score?.documentId || "",
      notes: score?.notes || "",
      targetScore: extra.targetScore || "",
      testCenter: extra.testCenter || "",
      registrationId: extra.registrationId || "",
      isVerified: Boolean(score?.isVerified),
    });
    setScoreModal({ editing: score });
  }

  async function saveScore(e) {
    e.preventDefault();
    const isCustom = scoreForm.examPreset === "CUSTOM";
    const resolvedName = (isCustom ? scoreForm.customExamName : scoreForm.name).trim();
    const requiresScore = !["PLANNED", "REGISTERED", "AWAITING_RESULTS", "CANCELLED"].includes(
      scoreForm.resultStatus,
    );
    if (!resolvedName) {
      setModalError(
        tr("Please enter the examination name.", "Укажите название экзамена."),
      );
      return;
    }
    if (requiresScore && !String(scoreForm.score).trim()) {
      setModalError(
        tr(
          "Please enter a score, or set Result Status to Planned / Registered / Awaiting Results.",
          "Укажите результат или выберите статус «Запланирован» / «Зарегистрирован» / «Ожидание результатов».",
        ),
      );
      return;
    }
    if (scoreForm.reportUrl.trim() && !toSafeExternalUrl(scoreForm.reportUrl.trim())) {
      setModalError(
        tr(
          "Report URL must be a valid http:// or https:// link.",
          "Ссылка на отчёт должна начинаться с http:// или https://.",
        ),
      );
      return;
    }
    const additionalDetails = {};
    if (scoreForm.targetScore.trim()) additionalDetails.targetScore = scoreForm.targetScore.trim();
    if (scoreForm.testCenter.trim()) additionalDetails.testCenter = scoreForm.testCenter.trim();
    if (scoreForm.registrationId.trim()) {
      additionalDetails.registrationId = scoreForm.registrationId.trim();
    }

    const payload = {
      testType: isCustom ? "OTHER" : scoreForm.testType || "OTHER",
      name: resolvedName,
      examCategory: scoreForm.examCategory,
      score: String(scoreForm.score ?? "").trim(),
      maxScore: scoreForm.maxScore.trim(),
      scoreFormat: scoreForm.scoreFormat,
      testDate: scoreForm.testDate,
      registrationDate: scoreForm.registrationDate,
      resultStatus: scoreForm.resultStatus,
      reportUrl: scoreForm.reportUrl,
      documentId: scoreForm.documentId,
      notes: scoreForm.notes,
      additionalDetails: Object.keys(additionalDetails).length > 0 ? additionalDetails : null,
      isVerified: scoreForm.isVerified,
    };

    setSaving(true);
    setModalError("");
    try {
      if (scoreModal?.editing) {
        const verificationChanged =
          Boolean(scoreForm.isVerified) !== Boolean(scoreModal.editing.isVerified);
        await academicProfileApi.updateTestScore(
          studentId,
          scoreModal.editing.id,
          payload,
          { allowVerification: canVerify && verificationChanged },
        );
      } else {
        await academicProfileApi.addTestScore(studentId, payload, {
          allowVerification: canVerify,
        });
      }
      setScoreModal(null);
      notifyChange(tr("Examination saved.", "Экзамен сохранён."));
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : tr("Could not save examination.", "Не удалось сохранить экзамен."),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveScore(score) {
    try {
      await academicProfileApi.archiveTestScore(studentId, score.id);
      notifyChange(tr(`Archived test score "${score.name}".`, `Тест «${score.name}» архивирован.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  // --- Activity handlers ---
  function openActivityModal(activity = null) {
    setModalError("");
    setActivityForm({
      category: activity?.rawCategory || "EXTRACURRICULAR",
      title: activity?.title || "",
      organization: activity?.organization || "",
      role: activity?.role || "",
      period: activity?.period || "",
      hoursPerWeek: activity?.hoursPerWeek ?? "",
      weeksPerYear: activity?.weeksPerYear ?? "",
      recognitionLevel: activity?.recognitionLevel || "",
      impact: activity?.impact || "",
      externalUrl: activity?.externalUrl || "",
    });
    setActivityModal({ editing: activity });
  }

  async function saveActivity(e) {
    e.preventDefault();
    if (!activityForm.title.trim()) return;
    setSaving(true);
    setModalError("");
    try {
      if (activityModal?.editing) {
        await academicProfileApi.updateActivity(
          studentId,
          activityModal.editing.id,
          activityForm,
        );
      } else {
        await academicProfileApi.addActivity(studentId, activityForm);
      }
      setActivityModal(null);
      notifyChange(tr("Activity saved.", "Активность сохранена."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not save activity.", "Ошибка сохранения."));
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveActivity(activity) {
    try {
      await academicProfileApi.archiveActivity(studentId, activity.id);
      notifyChange(tr(`Archived "${activity.title}".`, `«${activity.title}» архивировано.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  if (loading && !profile) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <GraduationCap size={28} />
          <h3>{tr("Loading academic profile...", "Загрузка академического профиля...")}</h3>
        </div>
      </div>
    );
  }

  if (error && !profile) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <h3>{tr("Could not load academic profile", "Ошибка загрузки академического профиля")}</h3>
          <p>{error}</p>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} />
            {tr("Retry", "Повторить")}
          </button>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {isReadOnly && (
        <div
          style={{
            padding: "11px 15px",
            borderRadius: 11,
            background: "var(--wise-surface-alt)",
            border: "1px solid var(--wise-border)",
            color: "var(--wise-text-secondary)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Lock size={14} />
          {mode === "secondary-curator"
            ? tr(
                "Secondary Curator view: academic records are read-only.",
                "Режим второго куратора: академический профиль доступен только для чтения.",
              )
            : tr(
                "Read-only view: academic records cannot be modified.",
                "Режим только для чтения: академический профиль недоступен для редактирования.",
              )}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          style={{
            padding: "11px 15px",
            borderRadius: 11,
            fontSize: 13.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: feedback.type === "error" ? "var(--wise-danger-bg)" : "var(--wise-success-bg)",
            color: feedback.type === "error" ? "var(--wise-danger-text)" : "var(--wise-success-text)",
            border:
              feedback.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 1. Academic Headlines & Flexible Exam Scores */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Academic Headlines & Exam Scores", "Академические показатели и экзамены")}</h2>
            <p>
              {tr(
                "GPA, grading scale, and all standardized or custom examinations (IELTS, SAT, TOEFL, CSCA, or any custom exam).",
                "GPA, шкала оценивания и все экзамены (IELTS, SAT, TOEFL, CSCA и любые другие экзамены).",
              )}
            </p>
          </div>
          {canWrite && (
            <div className={styles.rowActions}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => openScoreModal(null)}
              >
                <Plus size={14} />
                {tr("Add Exam", "Добавить экзамен")}
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={openSummaryEdit}
              >
                <Pencil size={14} />
                {tr("Edit summary", "Редактировать")}
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 11,
              border: "1px solid var(--wise-border)",
              background: "var(--wise-surface-alt)",
            }}
          >
            <div style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 600 }}>
              GPA
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--wise-navy)", marginTop: 4 }}>
              {profile.gpa || "—"}
            </div>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 11,
              border: "1px solid var(--wise-border)",
              background: "var(--wise-surface-alt)",
            }}
          >
            <div style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 600 }}>
              {tr("Grading Scale", "Шкала")}
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--wise-navy)", marginTop: 4 }}>
              {profile.gradingScale || "—"}
            </div>
          </div>

          {buildExamHeadlineItems(profile).map((exam) => {
            const isPlanned =
              exam.rawResultStatus === "PLANNED" ||
              exam.rawResultStatus === "REGISTERED" ||
              exam.rawResultStatus === "AWAITING_RESULTS";
            const scoreLabel = exam.score
              ? `${exam.score}${exam.maxScore ? ` / ${exam.maxScore}` : ""}`
              : exam.targetScore
                ? `${tr("Target", "Цель")}: ${exam.targetScore}${exam.maxScore ? ` / ${exam.maxScore}` : ""}`
                : tr("Planned", "Запланирован");

            return (
              <div
                key={exam.id}
                style={{
                  padding: "12px 14px",
                  borderRadius: 11,
                  border: "1px solid var(--wise-border)",
                  background: "var(--wise-surface-alt)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 4,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                  <div style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 700 }}>
                    {exam.name}
                  </div>
                  {canWrite && exam.raw && (
                    <div style={{ display: "inline-flex", gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => openScoreModal(exam.raw)}
                        title={tr("Edit exam", "Редактировать экзамен")}
                        style={{
                          background: "none",
                          border: 0,
                          padding: 2,
                          cursor: "pointer",
                          color: "var(--wise-muted)",
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchiveScore(exam.raw)}
                        title={tr("Remove exam", "Удалить экзамен")}
                        style={{
                          background: "none",
                          border: 0,
                          padding: 2,
                          cursor: "pointer",
                          color: "var(--wise-danger-text)",
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>

                <div style={{ fontSize: 15.5, fontWeight: 700, color: "var(--wise-navy)" }}>
                  {scoreLabel}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", fontSize: 11, color: "var(--wise-muted)" }}>
                  <span
                    className={`${styles.badge} ${
                      isPlanned ? styles.badgeBlue : styles.badgeSuccess
                    }`}
                    style={{ fontSize: 10, padding: "1px 6px" }}
                  >
                    {exam.resultStatus}
                  </span>
                  {exam.testDate && <span>{exam.testDate}</span>}
                  {exam.isVerified && (
                    <CheckCircle2 size={12} color="var(--wise-success-text)" />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {buildExamHeadlineItems(profile).length === 0 && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border: "1px dashed var(--wise-border)",
              background: "var(--wise-surface)",
              fontSize: 13,
              color: "var(--wise-muted)",
              marginBottom: 12,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <span>
              {tr(
                "No exams added yet. Add IELTS, SAT, TOEFL, CSCA, ACT, Duolingo, or any custom examination.",
                "Экзамены пока не добавлены. Добавьте IELTS, SAT, TOEFL, CSCA, ACT, Duolingo или любой другой экзамен.",
              )}
            </span>
            {canWrite && (
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => openScoreModal(null)}
              >
                <Plus size={13} /> {tr("Add Exam", "Добавить экзамен")}
              </button>
            )}
          </div>
        )}

        {profile.intendedMajors?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
            {profile.intendedMajors.map((m) => (
              <span key={m} className={`${styles.badge} ${styles.badgeBlue}`}>
                {m}
              </span>
            ))}
          </div>
        )}

        {profile.academicSummary && (
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--wise-text-secondary)", lineHeight: 1.6 }}>
            {profile.academicSummary}
          </p>
        )}
      </div>

      {/* 2. Schools History */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Schools & Education History", "Школы и история обучения")}</h2>
            <p>{tr("Current and previous educational institutions.", "Текущая и предыдущие школы.")}</p>
          </div>
          {canWrite && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => openSchoolModal(null)}
            >
              <Plus size={14} />
              {tr("Add school", "Добавить школу")}
            </button>
          )}
        </div>

        {profile.schools.length === 0 ? (
          <div className={styles.emptyState}>
            <Building2 size={24} />
            <p>{tr("No schools recorded yet.", "Школы ещё не добавлены.")}</p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {profile.schools.map((school) => (
              <div key={school.id} className={styles.listItem}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong>{school.name}</strong>
                    {school.isCurrent && (
                      <span className={`${styles.badge} ${styles.badgeGreen}`}>
                        {tr("Current", "Текущая")}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--wise-muted)" }}>
                    {[school.location, school.years, school.curriculum, school.gpa ? `GPA: ${school.gpa}` : ""]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                </div>
                {canWrite && (
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.iconActionBtn}
                      onClick={() => openSchoolModal(school)}
                      title={tr("Edit school", "Редактировать")}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                      onClick={() => handleArchiveSchool(school)}
                      title={tr("Archive school", "Удалить")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Academic Term Records (Grades & Versioned History) */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Academic Term Records & Grades", "Академические записи по семестрам")}</h2>
            <p>
              {tr(
                "Semester/term GPAs with immutable update snapshots and staff verification.",
                "Успеваемость по семестрам с сохранением истории изменений и верификацией.",
              )}
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => openRecordModal(null)}
            >
              <Plus size={14} />
              {tr("Add record", "Добавить запись")}
            </button>
          )}
        </div>

        {profile.academicRecords.length === 0 ? (
          <div className={styles.emptyState}>
            <BookOpen size={24} />
            <p>{tr("No academic term records yet.", "Записей об успеваемости пока нет.")}</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Term / Year", "Семестр / год")}</th>
                  <th>GPA</th>
                  <th>{tr("Class Rank", "Рейтинг")}</th>
                  <th>{tr("Verification", "Верификация")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                </tr>
              </thead>
              <tbody>
                {profile.academicRecords.map((rec) => (
                  <tr key={rec.id}>
                    <td>
                      <strong>{rec.term}</strong>
                      {rec.academicYear && (
                        <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>{rec.academicYear}</div>
                      )}
                    </td>
                    <td>
                      <strong>{rec.gpa}</strong>
                      {rec.gradingScale && (
                        <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{rec.gradingScale}</div>
                      )}
                    </td>
                    <td>{rec.classRank || "—"}</td>
                    <td>
                      <StatusBadge value={rec.verificationStatus} />
                    </td>
                    <td>
                      <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => openRecordHistory(rec)}
                        >
                          <History size={13} />
                          {tr("History", "История")} ({rec.history?.length || 0})
                        </button>
                        {canWrite && (
                          <>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              onClick={() => openRecordModal(rec)}
                              title={tr("Edit record", "Редактировать")}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                              onClick={() => handleArchiveRecord(rec)}
                              title={tr("Archive record", "Архивировать")}
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Flexible Examinations & Test Results */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Examinations & Test Scores", "Экзамены и результаты тестов")}</h2>
            <p>
              {tr(
                "Track IELTS, SAT, TOEFL, ACT, Duolingo, PTE Academic, Cambridge English, CSCA, HSK, JLPT, GRE, GMAT, or any custom examination.",
                "Учёт IELTS, SAT, TOEFL, ACT, Duolingo, PTE Academic, Cambridge English, CSCA, HSK, JLPT, GRE, GMAT и любых других экзаменов.",
              )}
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => openScoreModal(null)}
            >
              <Plus size={14} />
              {tr("Add Examination", "Добавить экзамен")}
            </button>
          )}
        </div>

        {profile.testScores.length > 0 && (
          <div className={styles.filterGroup} style={{ marginBottom: 12 }}>
            {[
              { key: "ALL", en: "All", ru: "Все" },
              { key: "COMPLETED", en: "Completed & Official", ru: "Сданные" },
              { key: "PLANNED", en: "Planned & Registered", ru: "Запланированные" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`${styles.filterPill} ${examFilter === tab.key ? styles.filterPillActive : ""}`}
                onClick={() => setExamFilter(tab.key)}
              >
                {tr(tab.en, tab.ru)}
              </button>
            ))}
          </div>
        )}

        {(() => {
          const visibleExams = profile.testScores.filter((ts) => {
            if (examFilter === "COMPLETED") {
              return ["COMPLETED", "OFFICIAL"].includes(ts.rawResultStatus || "COMPLETED");
            }
            if (examFilter === "PLANNED") {
              return ["PLANNED", "REGISTERED", "AWAITING_RESULTS"].includes(
                ts.rawResultStatus || "",
              );
            }
            return true;
          });
          if (visibleExams.length === 0) {
            return (
              <div className={styles.emptyState}>
                <GraduationCap size={24} />
                <p>
                  {profile.testScores.length === 0
                    ? tr("No examinations recorded yet.", "Экзамены ещё не добавлены.")
                    : tr("No examinations match this filter.", "Нет экзаменов по этому фильтру.")}
                </p>
              </div>
            );
          }
          return (
            <div className={styles.listStack}>
              {visibleExams.map((ts) => {
                const extra = ts.additionalDetails || {};
                const statusTone =
                  ts.rawResultStatus === "OFFICIAL" || ts.rawResultStatus === "COMPLETED"
                    ? styles.badgeGreen
                    : ts.rawResultStatus === "CANCELLED"
                      ? styles.badgeDanger
                      : styles.badgeYellow;
                return (
                  <div key={ts.id} className={styles.listItem}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 14.5 }}>{ts.name}</strong>
                        {ts.examCategory && (
                          <span className={`${styles.badge} ${styles.badgeBlue}`}>
                            {ts.examCategory}
                          </span>
                        )}
                        <span className={`${styles.badge} ${statusTone}`}>
                          {ts.resultStatus || "Completed"}
                        </span>
                        {ts.score ? (
                          <span style={{ fontWeight: 700, color: "var(--wise-accent-text)" }}>
                            {ts.score}
                            {ts.maxScore ? ` / ${ts.maxScore}` : ""}
                            {ts.scoreFormat ? ` (${ts.scoreFormat})` : ""}
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--wise-muted)", fontStyle: "italic" }}>
                            {tr("Score pending", "Ожидается балл")}
                          </span>
                        )}
                        {ts.isVerified && (
                          <span className={`${styles.badge} ${styles.badgeGreen}`}>
                            <ShieldCheck size={12} /> {tr("Verified", "Подтверждён")}
                          </span>
                        )}
                        {ts.createdByRole && ts.createdByName && (
                          <CreatorRoleBadge
                            role={ts.createdByRole}
                            name={ts.createdByName}
                            compact
                          />
                        )}
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
                        {[
                          ts.testDate ? `${tr("Exam date", "Дата экзамена")}: ${ts.testDate}` : "",
                          ts.registrationDate
                            ? `${tr("Registered", "Регистрация")}: ${ts.registrationDate}`
                            : "",
                          extra.targetScore
                            ? `${tr("Target", "Цель")}: ${extra.targetScore}`
                            : "",
                          extra.testCenter ? `${tr("Center", "Центр")}: ${extra.testCenter}` : "",
                          extra.registrationId ? `ID: ${extra.registrationId}` : "",
                          ts.notes,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                      {(ts.reportUrl || ts.document) && (
                        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
                          {ts.reportUrl && toSafeExternalUrl(ts.reportUrl) && (
                            <a
                              href={toSafeExternalUrl(ts.reportUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: 12,
                                fontWeight: 600,
                                color: "var(--wise-accent-text)",
                              }}
                            >
                              <ExternalLink size={12} /> {tr("Official Score Report", "Официальный отчёт")}
                            </a>
                          )}
                          {ts.document && (
                            <a
                              href={documentsApi.getDirectDownloadUrl(ts.document.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: 12,
                                fontWeight: 600,
                                color: "var(--wise-purple-text)",
                              }}
                            >
                              <FileText size={12} /> {ts.document.title || ts.document.originalFileName}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                    {canWrite && (
                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          onClick={() => openScoreModal(ts)}
                          title={tr("Edit examination", "Редактировать экзамен")}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleArchiveScore(ts)}
                          title={tr("Remove examination", "Удалить экзамен")}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* 5. Activities, Projects, Research & Honors */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Activities, Projects & Honors", "Активности, проекты и награды")}</h2>
            <p>
              {tr(
                "Extracurriculars, research, work experience, olympiads, and portfolio links.",
                "Внеучебная деятельность, исследования, олимпиады, награды и ссылки.",
              )}
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={() => openActivityModal(null)}
            >
              <Plus size={14} />
              {tr("Add activity", "Добавить активность")}
            </button>
          )}
        </div>

        {profile.activities.length === 0 ? (
          <div className={styles.emptyState}>
            <Award size={24} />
            <p>{tr("No activities or honors added yet.", "Активности и награды пока не добавлены.")}</p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {profile.activities.map((act) => (
              <div key={act.id} className={styles.listItem}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className={`${styles.badge} ${styles.badgePurple}`}>{act.category}</span>
                    <strong>{act.title}</strong>
                    {act.recognitionLevel && (
                      <span className={`${styles.badge} ${styles.badgeYellow}`}>
                        {act.recognitionLevel}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                    {[
                      act.organization,
                      act.role,
                      act.period,
                      act.hoursPerWeek ? `${act.hoursPerWeek}h/wk` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {act.impact && (
                    <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
                      {act.impact}
                    </p>
                  )}
                  {toSafeExternalUrl(act.externalUrl) && (
                    <a
                      href={toSafeExternalUrl(act.externalUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        fontSize: 12.5,
                        color: "var(--wise-accent-text)",
                        marginTop: 4,
                      }}
                    >
                      {act.externalUrl}
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                {canWrite && (
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.iconActionBtn}
                      onClick={() => openActivityModal(act)}
                      title={tr("Edit activity", "Редактировать")}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                      onClick={() => handleArchiveActivity(act)}
                      title={tr("Archive activity", "Архивировать")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* --- Modals --- */}
      {showSummaryModal && (
        <Modal
          title={tr("Edit Academic Summary", "Редактировать академическую сводку")}
          onClose={() => setShowSummaryModal(false)}
        >
          <form className={styles.formStack} onSubmit={saveSummary}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>GPA</label>
                <input
                  value={summaryForm.gpa}
                  onChange={(e) => setSummaryForm((p) => ({ ...p, gpa: e.target.value }))}
                  placeholder="3.94 / 4.0"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Grading Scale", "Шкала оценивания")}</label>
                <input
                  value={summaryForm.gradingScale}
                  onChange={(e) => setSummaryForm((p) => ({ ...p, gradingScale: e.target.value }))}
                  placeholder="4.0 Unweighted"
                />
              </div>
              <div className={styles.formField}>
                <label>SAT</label>
                <input
                  value={summaryForm.satScore}
                  onChange={(e) => setSummaryForm((p) => ({ ...p, satScore: e.target.value }))}
                  placeholder="1520"
                />
              </div>
              <div className={styles.formField}>
                <label>ACT</label>
                <input
                  value={summaryForm.actScore}
                  onChange={(e) => setSummaryForm((p) => ({ ...p, actScore: e.target.value }))}
                  placeholder="34"
                />
              </div>
              <div className={styles.formField}>
                <label>IELTS</label>
                <input
                  value={summaryForm.ieltsScore}
                  onChange={(e) => setSummaryForm((p) => ({ ...p, ieltsScore: e.target.value }))}
                  placeholder="8.0"
                />
              </div>
              <div className={styles.formField}>
                <label>TOEFL</label>
                <input
                  value={summaryForm.toeflScore}
                  onChange={(e) => setSummaryForm((p) => ({ ...p, toeflScore: e.target.value }))}
                  placeholder="112"
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Intended Majors (comma-separated)", "Целевые специальности (через запятую)")}</label>
              <input
                value={summaryForm.intendedMajorsText}
                onChange={(e) =>
                  setSummaryForm((p) => ({ ...p, intendedMajorsText: e.target.value }))
                }
                placeholder="Computer Science, Applied Mathematics"
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Academic Summary", "Академическое резюме")}</label>
              <textarea
                rows={3}
                value={summaryForm.academicSummary}
                onChange={(e) =>
                  setSummaryForm((p) => ({ ...p, academicSummary: e.target.value }))
                }
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowSummaryModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? tr("Saving...", "Сохранение...") : tr("Save Changes", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {schoolModal && (
        <Modal
          title={
            schoolModal.editing
              ? tr("Edit School", "Редактировать школу")
              : tr("Add School", "Добавить школу")
          }
          onClose={() => setSchoolModal(null)}
        >
          <form className={styles.formStack} onSubmit={saveSchool}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("School Name *", "Название школы *")}</label>
              <input
                required
                value={schoolForm.name}
                onChange={(e) => setSchoolForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Location", "Город / страна")}</label>
                <input
                  value={schoolForm.location}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, location: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Years", "Годы обучения")}</label>
                <input
                  value={schoolForm.years}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, years: e.target.value }))}
                  placeholder="2023 - 2027"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Curriculum", "Программа")}</label>
                <input
                  value={schoolForm.curriculum}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, curriculum: e.target.value }))}
                  placeholder="IB / AP / National Honors"
                />
              </div>
              <div className={styles.formField}>
                <label>GPA</label>
                <input
                  value={schoolForm.gpa}
                  onChange={(e) => setSchoolForm((p) => ({ ...p, gpa: e.target.value }))}
                />
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={schoolForm.isCurrent}
                onChange={(e) => setSchoolForm((p) => ({ ...p, isCurrent: e.target.checked }))}
              />
              {tr("Current school", "Текущая школа")}
            </label>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setSchoolModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {recordModal && (
        <Modal
          title={
            recordModal.editing
              ? tr("Edit Academic Record", "Редактировать запись")
              : tr("Add Academic Record", "Добавить академическую запись")
          }
          onClose={() => setRecordModal(null)}
        >
          <form className={styles.formStack} onSubmit={saveRecord}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Term *", "Семестр / период *")}</label>
                <input
                  required
                  value={recordForm.term}
                  onChange={(e) => setRecordForm((p) => ({ ...p, term: e.target.value }))}
                  placeholder="Grade 11 Fall"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Academic Year", "Учебный год")}</label>
                <input
                  value={recordForm.academicYear}
                  onChange={(e) => setRecordForm((p) => ({ ...p, academicYear: e.target.value }))}
                  placeholder="2025-2026"
                />
              </div>
              <div className={styles.formField}>
                <label>GPA *</label>
                <input
                  required
                  value={recordForm.gpa}
                  onChange={(e) => setRecordForm((p) => ({ ...p, gpa: e.target.value }))}
                  placeholder="3.95 / 4.0"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Class Rank", "Рейтинг в классе")}</label>
                <input
                  value={recordForm.classRank}
                  onChange={(e) => setRecordForm((p) => ({ ...p, classRank: e.target.value }))}
                  placeholder="Top 5%"
                />
              </div>
            </div>
            {canVerify && (
              <div className={styles.formField}>
                <label>{tr("Verification Status (Staff only)", "Статус верификации")}</label>
                <WiseSelect
                  value={recordForm.verificationStatus}
                  onChange={(val) =>
                    setRecordForm((p) => ({ ...p, verificationStatus: val }))
                  }
                  options={VERIFICATION_STATUS_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              </div>
            )}
            {recordModal.editing && (
              <div className={styles.formField}>
                <label>{tr("Reason for update (saved in history)", "Причина изменения (для истории)")}</label>
                <input
                  value={recordForm.changeReason}
                  onChange={(e) => setRecordForm((p) => ({ ...p, changeReason: e.target.value }))}
                  placeholder={tr("Official transcript received", "Получен официальный транскрипт")}
                />
              </div>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setRecordModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {historyModal && (
        <Modal
          title={`${tr("Record History", "История изменений")}: ${historyModal.record.term}`}
          onClose={() => setHistoryModal(null)}
        >
          {historyModal.loading ? (
            <p>{tr("Loading history...", "Загрузка истории...")}</p>
          ) : historyModal.items.length === 0 ? (
            <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
              {tr("No previous revisions recorded yet.", "Предыдущих версий пока нет.")}
            </p>
          ) : (
            <div className={styles.listStack}>
              {historyModal.items.map((h) => (
                <div key={h.id} className={styles.listItem}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>
                        {h.term || tr("Previous snapshot", "Предыдущая версия")}
                        {h.academicYear ? ` (${h.academicYear})` : ""} — GPA: {h.gpa || "—"}
                      </strong>
                      {h.classRank && (
                        <span className={`${styles.badge} ${styles.badgeGray}`}>
                          {tr("Rank", "Рейтинг")}: {h.classRank}
                        </span>
                      )}
                      {h.verificationStatus && (
                        <StatusBadge value={h.verificationStatus} />
                      )}
                    </div>
                    {h.changeReason && (
                      <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>
                        {h.changeReason}
                      </p>
                    )}
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {[
                        h.changedByName || "",
                        h.createdAt ? new Date(h.createdAt).toLocaleString() : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {scoreModal && (
        <Modal
          title={
            scoreModal.editing
              ? tr("Edit Examination", "Редактировать экзамен")
              : tr("Add Examination", "Добавить экзамен")
          }
          subtitle={tr(
            "Select a common examination or choose 'Other / Custom Exam' to add any language, entrance, or institution-specific exam.",
            "Выберите экзамен из списка или «Другой / свой экзамен» для ввода любого названия и шкалы оценки.",
          )}
          onClose={() => setScoreModal(null)}
          maxWidth={680}
        >
          <form className={styles.formStack} onSubmit={saveScore}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Examination *", "Экзамен *")}</label>
                <WiseSelect
                  value={scoreForm.examPreset}
                  onChange={handleExamPresetChange}
                  options={PREDEFINED_EXAM_PRESETS.map((p) => ({
                    value: p.key,
                    label:
                      p.key === "CUSTOM"
                        ? tr("Other / Custom Exam", "Другой / свой экзамен")
                        : p.label,
                    sublabel: p.category,
                  }))}
                />
              </div>

              {scoreForm.examPreset === "CUSTOM" ? (
                <div className={styles.formField}>
                  <label>{tr("Custom Examination Name *", "Название своего экзамена *")}</label>
                  <input
                    required
                    value={scoreForm.customExamName}
                    onChange={(e) =>
                      setScoreForm((p) => ({
                        ...p,
                        customExamName: e.target.value,
                        name: e.target.value,
                      }))
                    }
                    placeholder={tr("e.g., CSCA, HSK 5, JLPT N2, TOPIK, GRE, GMAT...", "Напр., CSCA, HSK 5, JLPT N2, TOPIK, GRE...")}
                  />
                </div>
              ) : (
                <div className={styles.formField}>
                  <label>{tr("Examination Display Name *", "Отображаемое название *")}</label>
                  <input
                    required
                    value={scoreForm.name}
                    onChange={(e) => setScoreForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="IELTS Academic / Digital SAT / CSCA"
                  />
                </div>
              )}

              <div className={styles.formField}>
                <label>{tr("Exam Category", "Категория экзамена")}</label>
                <WiseSelect
                  value={scoreForm.examCategory}
                  onChange={(val) => setScoreForm((p) => ({ ...p, examCategory: val }))}
                  options={EXAM_CATEGORY_OPTIONS.map((c) => ({ value: c, label: c }))}
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Result Status", "Статус результата")}</label>
                <WiseSelect
                  value={scoreForm.resultStatus}
                  onChange={(val) => setScoreForm((p) => ({ ...p, resultStatus: val }))}
                  options={EXAM_RESULT_STATUS_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.label,
                  }))}
                />
              </div>

              <div className={styles.formField}>
                <label>
                  {["PLANNED", "REGISTERED", "AWAITING_RESULTS", "CANCELLED"].includes(
                    scoreForm.resultStatus,
                  )
                    ? tr("Score (Optional until results arrive)", "Балл (необязательно до получения)")
                    : tr("Score *", "Балл *")}
                </label>
                <input
                  required={
                    !["PLANNED", "REGISTERED", "AWAITING_RESULTS", "CANCELLED"].includes(
                      scoreForm.resultStatus,
                    )
                  }
                  value={scoreForm.score}
                  onChange={(e) => setScoreForm((p) => ({ ...p, score: e.target.value }))}
                  placeholder={
                    PREDEFINED_EXAM_PRESETS.find((p) => p.key === scoreForm.examPreset)
                      ?.placeholder || "e.g., 7.5, 1510, 88%, C1, Pass"
                  }
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Maximum Possible Score", "Максимальный балл")}</label>
                <input
                  value={scoreForm.maxScore}
                  onChange={(e) => setScoreForm((p) => ({ ...p, maxScore: e.target.value }))}
                  placeholder={tr("e.g., 9.0, 1600, 120, 100%", "Напр., 9.0, 1600, 120, 100%")}
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Scoring Format", "Формат оценки")}</label>
                <WiseSelect
                  value={scoreForm.scoreFormat}
                  onChange={(val) => setScoreForm((p) => ({ ...p, scoreFormat: val }))}
                  options={EXAM_SCORE_FORMAT_OPTIONS.map((f) => ({ value: f, label: f }))}
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Exam Date", "Дата экзамена")}</label>
                <input
                  type="date"
                  value={scoreForm.testDate}
                  onChange={(e) => setScoreForm((p) => ({ ...p, testDate: e.target.value }))}
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Registration Date", "Дата регистрации")}</label>
                <input
                  type="date"
                  value={scoreForm.registrationDate}
                  onChange={(e) =>
                    setScoreForm((p) => ({ ...p, registrationDate: e.target.value }))
                  }
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Certificate / Result Document", "Сертификат / документ")}</label>
                <WiseSelect
                  value={scoreForm.documentId || ""}
                  onChange={(val) => setScoreForm((p) => ({ ...p, documentId: val }))}
                  options={[
                    { value: "", label: tr("None", "Не выбран") },
                    ...studentDocs.map((d) => ({
                      value: d.id,
                      label: d.title || d.originalFileName || d.id,
                    })),
                  ]}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Target Score (Optional)", "Целевой балл")}</label>
                <input
                  value={scoreForm.targetScore}
                  onChange={(e) => setScoreForm((p) => ({ ...p, targetScore: e.target.value }))}
                  placeholder="e.g., 8.0 / 1550"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Test Center / Institution (Optional)", "Центр сдачи / ВУЗ")}</label>
                <input
                  value={scoreForm.testCenter}
                  onChange={(e) => setScoreForm((p) => ({ ...p, testCenter: e.target.value }))}
                  placeholder={tr("e.g., British Council / Online", "Напр., British Council / Онлайн")}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Registration ID (Optional)", "Номер регистрации")}</label>
                <input
                  value={scoreForm.registrationId}
                  onChange={(e) =>
                    setScoreForm((p) => ({ ...p, registrationId: e.target.value }))
                  }
                  placeholder="REG-2026-..."
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Official Score Report URL", "Ссылка на официальный отчёт")}</label>
                <input
                  type="url"
                  value={scoreForm.reportUrl}
                  onChange={(e) => setScoreForm((p) => ({ ...p, reportUrl: e.target.value }))}
                  placeholder="https://..."
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Notes", "Заметки")}</label>
              <textarea
                rows={2}
                value={scoreForm.notes}
                onChange={(e) => setScoreForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder={tr(
                  "Section breakdown, retake plans, or exam-specific remarks...",
                  "Баллы по секциям, планы пересдачи или заметки...",
                )}
              />
            </div>

            {canVerify && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                <input
                  type="checkbox"
                  checked={scoreForm.isVerified}
                  onChange={(e) =>
                    setScoreForm((p) => ({ ...p, isVerified: e.target.checked }))
                  }
                />
                <CheckCircle2 size={14} color="var(--wise-success-text)" />
                {tr("Verified score (Staff only)", "Подтверждённый результат (только сотрудники)")}
              </label>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setScoreModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? tr("Saving...", "Сохранение...") : tr("Save Examination", "Сохранить экзамен")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {activityModal && (
        <Modal
          title={
            activityModal.editing
              ? tr("Edit Activity / Honor", "Редактировать активность")
              : tr("Add Activity / Honor", "Добавить активность / награду")
          }
          onClose={() => setActivityModal(null)}
        >
          <form className={styles.formStack} onSubmit={saveActivity}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category *", "Категория *")}</label>
                <WiseSelect
                  value={activityForm.category}
                  onChange={(val) => setActivityForm((p) => ({ ...p, category: val }))}
                  options={ACTIVITY_CATEGORY_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Title *", "Название *")}</label>
                <input
                  required
                  value={activityForm.title}
                  onChange={(e) => setActivityForm((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Organization", "Организация")}</label>
                <input
                  value={activityForm.organization}
                  onChange={(e) => setActivityForm((p) => ({ ...p, organization: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Role", "Роль")}</label>
                <input
                  value={activityForm.role}
                  onChange={(e) => setActivityForm((p) => ({ ...p, role: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Period", "Период")}</label>
                <input
                  value={activityForm.period}
                  onChange={(e) => setActivityForm((p) => ({ ...p, period: e.target.value }))}
                  placeholder="2025 - 2026"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Recognition Level", "Уровень признания")}</label>
                <input
                  value={activityForm.recognitionLevel}
                  onChange={(e) =>
                    setActivityForm((p) => ({ ...p, recognitionLevel: e.target.value }))
                  }
                  placeholder="National / International"
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Impact / Description", "Достижение / описание")}</label>
              <textarea
                rows={3}
                value={activityForm.impact}
                onChange={(e) => setActivityForm((p) => ({ ...p, impact: e.target.value }))}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("External URL", "Ссылка (GitHub / портфолио)")}</label>
              <input
                type="url"
                value={activityForm.externalUrl}
                onChange={(e) => setActivityForm((p) => ({ ...p, externalUrl: e.target.value }))}
                placeholder="https://..."
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setActivityModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
