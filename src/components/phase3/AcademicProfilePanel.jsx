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
import { useLanguage } from "../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import {
  ACTIVITY_CATEGORY_OPTIONS,
  TEST_TYPE_OPTIONS,
  VERIFICATION_STATUS_OPTIONS,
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

  // Test score modal
  const [scoreModal, setScoreModal] = useState(null);
  const [scoreForm, setScoreForm] = useState({
    testType: "SAT",
    name: "",
    score: "",
    maxScore: "",
    testDate: "",
    reportUrl: "",
    documentId: "",
    notes: "",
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

  // --- Test Score handlers ---
  function openScoreModal(score = null) {
    setModalError("");
    setScoreForm({
      testType: score?.testType || "SAT",
      name: score?.name || "",
      score: score?.score || "",
      maxScore: score?.maxScore || "",
      testDate: score?.testDate || "",
      reportUrl: score?.reportUrl || "",
      documentId: score?.documentId || "",
      notes: score?.notes || "",
      isVerified: Boolean(score?.isVerified),
    });
    setScoreModal({ editing: score });
  }

  async function saveScore(e) {
    e.preventDefault();
    if (!scoreForm.name.trim() || !String(scoreForm.score).trim()) return;
    if (scoreForm.reportUrl.trim() && !toSafeExternalUrl(scoreForm.reportUrl.trim())) {
      setModalError(
        tr(
          "Report URL must be a valid http:// or https:// link.",
          "Ссылка на отчёт должна начинаться с http:// или https://.",
        ),
      );
      return;
    }
    setSaving(true);
    setModalError("");
    try {
      if (scoreModal?.editing) {
        const verificationChanged =
          Boolean(scoreForm.isVerified) !== Boolean(scoreModal.editing.isVerified);
        await academicProfileApi.updateTestScore(
          studentId,
          scoreModal.editing.id,
          scoreForm,
          { allowVerification: canVerify && verificationChanged },
        );
      } else {
        await academicProfileApi.addTestScore(studentId, scoreForm, {
          allowVerification: canVerify,
        });
      }
      setScoreModal(null);
      notifyChange(tr("Test score saved.", "Результат теста сохранён."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Invalid test score.", "Некорректный балл теста."));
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

      {/* 1. Academic Overview & Headline Scores */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Academic Summary & Headline Scores", "Академическая сводка и ключевые баллы")}</h2>
            <p>
              {tr(
                "GPA, grading scale, standardized test headline scores, and intended majors.",
                "GPA, шкала оценивания, основные баллы экзаменов и целевые направления.",
              )}
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={openSummaryEdit}
            >
              <Pencil size={14} />
              {tr("Edit summary", "Редактировать")}
            </button>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 12,
            marginBottom: 14,
          }}
        >
          {[
            { label: "GPA", value: profile.gpa || "—" },
            { label: tr("Grading Scale", "Шкала"), value: profile.gradingScale || "—" },
            { label: "SAT", value: profile.satScore || "—" },
            { label: "ACT", value: profile.actScore || "—" },
            { label: "IELTS", value: profile.ieltsScore || "—" },
            { label: "TOEFL", value: profile.toeflScore || "—" },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                padding: "12px 14px",
                borderRadius: 11,
                border: "1px solid var(--wise-border)",
                background: "var(--wise-surface-alt)",
              }}
            >
              <div style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 600 }}>
                {item.label}
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--wise-navy)", marginTop: 4 }}>
                {item.value}
              </div>
            </div>
          ))}
        </div>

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

      {/* 4. Standardized & English Proficiency Test Scores */}
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Standardized & English Proficiency Tests", "Стандартизированные и языковые тесты")}</h2>
            <p>
              {tr(
                "SAT, ACT, IELTS, TOEFL, Duolingo, AP, IB, and additional exam results with range validation.",
                "SAT, ACT, IELTS, TOEFL, Duolingo, AP, IB и другие экзамены с валидацией шкал.",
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
              {tr("Add test score", "Добавить тест")}
            </button>
          )}
        </div>

        {profile.testScores.length === 0 ? (
          <div className={styles.emptyState}>
            <GraduationCap size={24} />
            <p>{tr("No test scores recorded yet.", "Результаты тестов ещё не добавлены.")}</p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {profile.testScores.map((ts) => (
              <div key={ts.id} className={styles.listItem}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className={`${styles.badge} ${styles.badgeBlue}`}>{ts.testType}</span>
                    <strong>{ts.name}</strong>
                    <span style={{ fontWeight: 700, color: "var(--wise-accent-text)" }}>
                      {ts.score}
                      {ts.maxScore ? ` / ${ts.maxScore}` : ""}
                    </span>
                    {ts.isVerified && (
                      <span className={`${styles.badge} ${styles.badgeGreen}`}>
                        <ShieldCheck size={12} /> {tr("Verified", "Подтверждён")}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
                    {[ts.testDate, ts.notes].filter(Boolean).join(" · ") || "—"}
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
                      title={tr("Edit score", "Редактировать")}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                      onClick={() => handleArchiveScore(ts)}
                      title={tr("Archive score", "Архивировать")}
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
              ? tr("Edit Test Score", "Редактировать тест")
              : tr("Add Test Score", "Добавить результат теста")
          }
          onClose={() => setScoreModal(null)}
        >
          <form className={styles.formStack} onSubmit={saveScore}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Test Type *", "Тип теста *")}</label>
                <WiseSelect
                  value={scoreForm.testType}
                  onChange={(val) => setScoreForm((p) => ({ ...p, testType: val }))}
                  options={TEST_TYPE_OPTIONS.map((t) => ({ value: t, label: t }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Test Name *", "Название *")}</label>
                <input
                  required
                  value={scoreForm.name}
                  onChange={(e) => setScoreForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Digital SAT / IELTS Academic"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Score *", "Балл *")}</label>
                <input
                  required
                  value={scoreForm.score}
                  onChange={(e) => setScoreForm((p) => ({ ...p, score: e.target.value }))}
                  placeholder="1510 or 8.0"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Max Score", "Макс. балл")}</label>
                <input
                  value={scoreForm.maxScore}
                  onChange={(e) => setScoreForm((p) => ({ ...p, maxScore: e.target.value }))}
                  placeholder="1600 or 9.0"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Test Date", "Дата сдачи")}</label>
                <input
                  type="date"
                  value={scoreForm.testDate}
                  onChange={(e) => setScoreForm((p) => ({ ...p, testDate: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Attached Document (Optional)", "Прикреплённый документ")}</label>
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
            <div className={styles.formField}>
              <label>{tr("Official Score Report URL (https://...)", "Ссылка на официальный отчёт (https://...)")}</label>
              <input
                type="url"
                value={scoreForm.reportUrl}
                onChange={(e) => setScoreForm((p) => ({ ...p, reportUrl: e.target.value }))}
                placeholder="https://studentscores.collegeboard.org/..."
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Notes", "Заметки")}</label>
              <input
                value={scoreForm.notes}
                onChange={(e) => setScoreForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder={tr("Optional test notes...", "Заметки о тесте...")}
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
                {tr("Verified score (Staff only)", "Подтверждённый балл")}
              </label>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setScoreModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={saving}>
                {saving ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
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
