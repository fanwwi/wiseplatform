"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  GraduationCap,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  APPLICATION_STATUS_OPTIONS,
  APPLICATION_TYPE_OPTIONS,
  READINESS_STATUS_OPTIONS,
  REQUIREMENT_TYPE_OPTIONS,
  STUDENT_EDITABLE_APPLICATION_STATUSES,
} from "../../lib/apiMappers";
import { applicationsApi } from "../../lib/services/applicationsApi";
import { universitiesApi } from "../../lib/services/universitiesApi";

/**
 * Live Student University Applications & Checklist Requirements panel.
 * Strictly separates shared University Catalog (universitiesApi) from per-student applications (applicationsApi).
 * RBAC modes:
 * - "admin": full application & requirement management + can add new universities to shared catalog
 * - "primary-curator": add catalog universities as applications, manage/review requirements, review readiness
 * - "student": view own applications (no internalNotes), edit permitted fields, submit requirements for review
 * - "secondary-curator": strictly read-only
 */
export default function StudentApplicationsPanel({
  studentId,
  mode = "admin",
  readOnly = false,
  onUpdated,
}) {
  const { tr } = useLanguage();
  const isReadOnly = readOnly || mode === "secondary-curator";
  const canManage =
    !isReadOnly && (mode === "admin" || mode === "primary-curator");
  const isAdmin = !isReadOnly && mode === "admin";
  const isStudent = !isReadOnly && mode === "student";

  const [applications, setApplications] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Add application modal (Admin & Primary Curator)
  const [showAddAppModal, setShowAddAppModal] = useState(false);
  const [appForm, setAppForm] = useState({
    universityId: "",
    programId: "",
    admissionCycleId: "",
    intendedProgramName: "",
    major: "",
    applicationType: "REGULAR_DECISION",
    deadlineAt: "",
    status: "RESEARCHING",
    notes: "",
    internalNotes: "",
  });

  // Quick add university to shared catalog (Admin only)
  const [showCreateUniModal, setShowCreateUniModal] = useState(false);
  const [uniForm, setUniForm] = useState({
    name: "",
    country: "USA",
    city: "",
    website: "",
    financialAidAvailable: false,
  });

  // Edit application modal
  const [editAppTarget, setEditAppTarget] = useState(null);
  const [editAppForm, setEditAppForm] = useState({
    intendedProgramName: "",
    major: "",
    applicationType: "REGULAR_DECISION",
    deadlineAt: "",
    status: "RESEARCHING",
    notes: "",
    internalNotes: "",
  });

  // Readiness review modal (Admin & Primary Curator)
  const [readinessTarget, setReadinessTarget] = useState(null);
  const [readinessStatus, setReadinessStatus] = useState("READY_TO_SUBMIT");
  const [readinessNotes, setReadinessNotes] = useState("");

  // Add requirement modal (Admin & Primary Curator)
  const [addReqTarget, setAddReqTarget] = useState(null);
  const [reqForm, setReqForm] = useState({
    title: "",
    requirementType: "ESSAY",
    dueAt: "",
    responsibleName: "",
    description: "",
  });

  // Review requirement modal (Admin & Primary Curator)
  const [reviewReqModal, setReviewReqModal] = useState(null); // { appId, req, decision }
  const [reviewReqFeedback, setReviewReqFeedback] = useState("");

  // Submit requirement modal (Student / Primary Curator / Admin)
  const [submitReqModal, setSubmitReqModal] = useState(null); // { appId, req }
  const [submitReqNotes, setSubmitReqNotes] = useState("");

  // Edit requirement modal
  const [editReqModal, setEditReqModal] = useState(null); // { appId, req }
  const [editReqForm, setEditReqForm] = useState({
    title: "",
    requirementType: "ESSAY",
    status: "PENDING",
    dueAt: "",
    responsibleName: "",
    description: "",
    notes: "",
  });

  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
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
        const apps = await applicationsApi.listByStudent(studentId, {
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        setApplications(apps);
        setError("");
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load applications.", "Не удалось загрузить заявки."),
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

  async function loadCatalogAndCycles() {
    const [uniRes, cycleList] = await Promise.all([
      universitiesApi.list({ limit: 100 }),
      universitiesApi.listCycles(),
    ]);
    setCatalog(uniRes.data || []);
    setCycles(cycleList || []);
    return { unis: uniRes.data || [], cycles: cycleList || [] };
  }

  function notify(text) {
    setFeedback({ type: "success", text });
    reload();
    if (typeof onUpdated === "function") onUpdated();
  }

  async function openAddAppModal() {
    setModalError("");
    try {
      const { unis, cycles: cyc } = await loadCatalogAndCycles();
      setAppForm({
        universityId: unis[0]?.id || "",
        programId: "",
        admissionCycleId: cyc[0]?.id || "",
        intendedProgramName: "",
        major: "",
        applicationType: "REGULAR_DECISION",
        deadlineAt: "",
        status: "RESEARCHING",
        notes: "",
        internalNotes: "",
      });
      setShowAddAppModal(true);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed to load university catalog.", "Ошибка загрузки каталога."),
      });
    }
  }

  async function handleCreateApplication(e) {
    e.preventDefault();
    if (!appForm.universityId) return;
    setBusy(true);
    setModalError("");
    try {
      await applicationsApi.create(studentId, appForm);
      setShowAddAppModal(false);
      notify(tr("University application added.", "Заявка в университет добавлена."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not create application.", "Ошибка создания заявки."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateCatalogUniversity(e) {
    e.preventDefault();
    if (!uniForm.name.trim() || !uniForm.country.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      const created = await universitiesApi.create(uniForm);
      const { unis } = await loadCatalogAndCycles();
      setAppForm((prev) => ({ ...prev, universityId: created.id || unis[0]?.id || "" }));
      setShowCreateUniModal(false);
      setUniForm({ name: "", country: "USA", city: "", website: "", financialAidAvailable: false });
      setFeedback({
        type: "success",
        text: tr(`Added "${created.name}" to shared catalog.`, `«${created.name}» добавлен в общий каталог.`),
      });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Could not add university.", "Ошибка добавления вуза."));
    } finally {
      setBusy(false);
    }
  }

  function openEditApplication(app) {
    setModalError("");
    setEditAppTarget(app);
    setEditAppForm({
      intendedProgramName: app.intendedProgramName || app.intendedProgram || "",
      major: app.major || "",
      applicationType: app.rawApplicationType || "REGULAR_DECISION",
      deadlineAt: app.deadline || "",
      status: app.rawStatus || "RESEARCHING",
      notes: app.notes || "",
      internalNotes: app.internalNotes || "",
    });
  }

  async function handleEditApplication(e) {
    e.preventDefault();
    if (!editAppTarget) return;
    setBusy(true);
    setModalError("");
    try {
      await applicationsApi.update(editAppTarget.id, editAppForm, {
        isStudent,
      });
      setEditAppTarget(null);
      notify(tr("Application updated.", "Заявка обновлена."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : tr("Update failed.", "Ошибка обновления."));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveApplication(app) {
    try {
      await applicationsApi.archive(app.id);
      notify(tr(`Archived application for ${app.name}.`, `Заявка в ${app.name} архивирована.`));
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  async function handleSaveReadiness(e) {
    e.preventDefault();
    if (!readinessTarget) return;
    setBusy(true);
    setModalError("");
    try {
      await applicationsApi.reviewReadiness(readinessTarget.id, {
        readinessStatus,
        internalNotes: readinessNotes,
      });
      setReadinessTarget(null);
      notify(tr("Application readiness updated.", "Статус готовности обновлён."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddRequirement(e) {
    e.preventDefault();
    if (!addReqTarget || !reqForm.title.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await applicationsApi.addRequirement(addReqTarget.id, reqForm);
      setAddReqTarget(null);
      setReqForm({
        title: "",
        requirementType: "ESSAY",
        dueAt: "",
        responsibleName: "",
        description: "",
      });
      notify(tr("Requirement added to checklist.", "Требование добавлено в чек-лист."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  function openSubmitRequirementModal(appId, req) {
    setModalError("");
    setSubmitReqNotes(req.notes || "");
    setSubmitReqModal({ appId, req });
  }

  async function handleSubmitRequirement(e) {
    e.preventDefault();
    if (!submitReqModal) return;
    setBusy(true);
    setModalError("");
    try {
      await applicationsApi.submitRequirement(
        submitReqModal.appId,
        submitReqModal.req.id,
        { notes: submitReqNotes },
      );
      const title = submitReqModal.req.title;
      setSubmitReqModal(null);
      setSubmitReqNotes("");
      notify(
        tr(
          `Submitted "${title}" for curator review.`,
          `Требование «${title}» отправлено на проверку.`,
        ),
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  function openEditRequirementModal(appId, req) {
    setModalError("");
    setEditReqForm({
      title: req.title || "",
      requirementType: req.rawRequirementType || "OTHER",
      status: req.rawStatus || "PENDING",
      dueAt: req.dueAt || "",
      responsibleName: req.responsibleName || "",
      description: req.description || "",
      notes: req.notes || "",
    });
    setEditReqModal({ appId, req });
  }

  async function handleUpdateRequirement(e) {
    e.preventDefault();
    if (!editReqModal) return;
    setBusy(true);
    setModalError("");
    try {
      const payload = isStudent
        ? {
            description: editReqForm.description,
            notes: editReqForm.notes,
            status:
              editReqForm.status === "PENDING" ||
              editReqForm.status === "IN_PROGRESS"
                ? editReqForm.status
                : undefined,
          }
        : {
            title: editReqForm.title,
            requirementType: editReqForm.requirementType,
            dueAt: editReqForm.dueAt,
            responsibleName: editReqForm.responsibleName,
            description: editReqForm.description,
            notes: editReqForm.notes,
            status:
              editReqForm.status && editReqForm.status !== "COMPLETED"
                ? editReqForm.status
                : undefined,
          };
      await applicationsApi.updateRequirement(
        editReqModal.appId,
        editReqModal.req.id,
        payload,
        { isStudent },
      );
      setEditReqModal(null);
      notify(tr("Requirement updated.", "Требование обновлено."));
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewRequirement(e) {
    e.preventDefault();
    if (!reviewReqModal) return;
    setBusy(true);
    setModalError("");
    try {
      await applicationsApi.reviewRequirement(
        reviewReqModal.appId,
        reviewReqModal.req.id,
        {
          decision: reviewReqModal.decision,
          feedback: reviewReqFeedback,
        },
      );
      setReviewReqModal(null);
      setReviewReqFeedback("");
      notify(
        reviewReqModal.decision === "APPROVED"
          ? tr("Requirement approved and marked completed.", "Требование одобрено и отмечено выполненным.")
          : tr("Revision requested on requirement.", "Запрошена доработка требования."),
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveRequirement(appId, req) {
    try {
      await applicationsApi.archiveRequirement(appId, req.id);
      reload();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    }
  }

  if (loading && applications.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <GraduationCap size={28} />
          <h3>{tr("Loading university applications...", "Загрузка заявок в университеты...")}</h3>
        </div>
      </div>
    );
  }

  if (error && applications.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <h3>{tr("Could not load applications", "Ошибка загрузки заявок")}</h3>
          <p>{error}</p>
          <button type="button" className={styles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} />
            {tr("Retry", "Повторить")}
          </button>
        </div>
      </div>
    );
  }

  const selectedCatalogUni = catalog.find((u) => u.id === appForm.universityId);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {isReadOnly && (
        <div
          style={{
            padding: "11px 15px",
            borderRadius: 11,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            color: "#475569",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Lock size={14} />
          {tr(
            "Secondary Curator view: student applications and requirements are read-only.",
            "Режим второго куратора: заявки и чек-листы доступны только для чтения.",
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
            background: feedback.type === "error" ? "#fef2f2" : "#ecfdf5",
            color: feedback.type === "error" ? "#991b1b" : "#065f46",
            border:
              feedback.type === "error"
                ? "1px solid #fecaca"
                : "1px solid #a7f3d0",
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

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2>{tr("Student University Applications", "Заявки студента в университеты")}</h2>
            <p>
              {tr(
                `${applications.length} tracked application${applications.length === 1 ? "" : "s"} with independent checklists and readiness reviews.`,
                `Отслеживается заявок: ${applications.length} (независимые чек-листы и проверка готовности).`,
              )}
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={openAddAppModal}
            >
              <Plus size={14} />
              {tr("Add application", "Добавить заявку")}
            </button>
          )}
        </div>

        {applications.length === 0 ? (
          <div className={styles.emptyState}>
            <GraduationCap size={26} />
            <h3>{tr("No university applications yet", "Заявок в университеты пока нет")}</h3>
            <p>
              {canManage
                ? tr("Add a university from the shared catalog to start tracking requirements.", "Добавьте университет из общего каталога, чтобы начать отслеживать требования.")
                : tr("Your Primary Curator or Admin will add universities to your application list.", "Ваш основной куратор или администратор добавит вузы в список заявок.")}
            </p>
          </div>
        ) : (
          <div className={styles.listStack}>
            {applications.map((app) => (
              <div
                key={app.id}
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: "1px solid #e6edf6",
                  background: "#fbfdff",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 15.5, color: "#142c4c" }}>{app.name}</strong>
                      <StatusBadge value={app.status} />
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {app.applicationType}
                      </span>
                      <span className={`${styles.badge} ${styles.badgePurple}`}>
                        {tr("Readiness", "Готовность")}: {app.readinessStatus}
                      </span>
                    </div>
                    <p style={{ margin: "5px 0 0", fontSize: 13, color: "#64748b" }}>
                      {[
                        app.location,
                        app.intendedProgram || app.major,
                        app.admissionCycleName,
                        app.deadline ? `${tr("Deadline", "Дедлайн")}: ${app.deadline}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {app.website && (
                      <a
                        href={app.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 12,
                          color: "#1769ea",
                          marginTop: 4,
                        }}
                      >
                        {app.website} <ExternalLink size={11} />
                      </a>
                    )}
                  </div>

                  <div className={styles.rowActions} style={{ flexWrap: "wrap" }}>
                    {(canManage || isStudent) && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => openEditApplication(app)}
                      >
                        <Pencil size={13} />
                        {tr("Edit", "Редактировать")}
                      </button>
                    )}
                    {canManage && (
                      <>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => {
                            setModalError("");
                            setReadinessStatus(app.rawReadinessStatus || "READY_TO_SUBMIT");
                            setReadinessNotes(app.internalNotes || "");
                            setReadinessTarget(app);
                          }}
                        >
                          <ShieldCheck size={13} />
                          {tr("Readiness", "Готовность")}
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleArchiveApplication(app)}
                          title={tr("Archive application", "Архивировать")}
                        >
                          <Archive size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {app.notes && (
                  <div style={{ fontSize: 12.5, padding: "8px 11px", borderRadius: 8, background: "#f1f5f9", color: "#334155" }}>
                    <strong>{tr("Notes:", "Заметки:")}</strong> {app.notes}
                  </div>
                )}

                {!isStudent && app.internalNotes && (
                  <div style={{ fontSize: 12.5, padding: "8px 11px", borderRadius: 8, background: "#fef3c7", color: "#92400e" }}>
                    <strong>{tr("Internal Staff Notes:", "Внутренние заметки:")}</strong> {app.internalNotes}
                  </div>
                )}

                {/* Requirement Progress & Checklist */}
                <div style={{ borderTop: "1px solid #e9eef5", paddingTop: 10 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      marginBottom: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                        <ClipboardCheck size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                        {tr("Requirements Checklist", "Чек-лист требований")} (
                        {app.requirementProgress.completed}/{app.requirementProgress.total} ·{" "}
                        {app.requirementProgress.completionPercent}%)
                      </span>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => {
                          setModalError("");
                          setAddReqTarget(app);
                        }}
                      >
                        <Plus size={12} />
                        {tr("Add requirement", "Добавить требование")}
                      </button>
                    )}
                  </div>

                  {app.requirements.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12.5, color: "#94a3b8" }}>
                      {tr("No requirements added yet.", "Требования пока не добавлены.")}
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {app.requirements.map((req) => (
                        <div
                          key={req.id}
                          style={{
                            padding: "10px 12px",
                            borderRadius: 9,
                            border: "1px solid #edf2f7",
                            background: "#ffffff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            flexWrap: "wrap",
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                              <strong style={{ fontSize: 13 }}>{req.title}</strong>
                              <span className={`${styles.badge} ${styles.badgeGray}`}>
                                {req.requirementType}
                              </span>
                              <StatusBadge value={req.status} />
                            </div>
                            <div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>
                              {[
                                req.dueAt ? `${tr("Due", "Срок")}: ${req.dueAt}` : "",
                                req.responsibleName ? `${tr("Owner", "Отв.")}: ${req.responsibleName}` : "",
                                req.notes ? `${tr("Notes", "Заметка")}: ${req.notes}` : "",
                                req.reviewFeedback ? `${tr("Feedback", "Отзыв")}: ${req.reviewFeedback}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>

                          <div className={styles.rowActions}>
                            {(isStudent || canManage) &&
                              req.rawStatus !== "COMPLETED" &&
                              req.rawStatus !== "WAIVED" &&
                              req.rawStatus !== "SUBMITTED" && (
                                <button
                                  type="button"
                                  className={styles.smallButton}
                                  onClick={() => openSubmitRequirementModal(app.id, req)}
                                >
                                  <Send size={12} />
                                  {tr("Submit", "Отправить")}
                                </button>
                              )}

                            {(canManage || (isStudent && req.rawStatus !== "COMPLETED" && req.rawStatus !== "WAIVED")) && (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                onClick={() => openEditRequirementModal(app.id, req)}
                                title={tr("Edit requirement", "Редактировать требование")}
                              >
                                <Pencil size={12} />
                              </button>
                            )}

                            {canManage && req.rawStatus === "SUBMITTED" && (
                              <>
                                <button
                                  type="button"
                                  className={styles.smallButton}
                                  onClick={() => {
                                    setModalError("");
                                    setReviewReqFeedback("");
                                    setReviewReqModal({
                                      appId: app.id,
                                      req,
                                      decision: "APPROVED",
                                    });
                                  }}
                                >
                                  <CheckCircle2 size={12} color="#16a34a" />
                                  {tr("Approve", "Одобрить")}
                                </button>
                                <button
                                  type="button"
                                  className={styles.smallButton}
                                  onClick={() => {
                                    setModalError("");
                                    setReviewReqFeedback("");
                                    setReviewReqModal({
                                      appId: app.id,
                                      req,
                                      decision: "REVISION_REQUIRED",
                                    });
                                  }}
                                >
                                  <RotateCcw size={12} color="#d97706" />
                                  {tr("Revision", "Доработка")}
                                </button>
                              </>
                            )}

                            {canManage && (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                onClick={() => handleArchiveRequirement(app.id, req)}
                                title={tr("Remove requirement", "Удалить требование")}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Application Modal (from Shared University Catalog) */}
      {showAddAppModal && (
        <Modal
          title={tr("Add University Application", "Добавить заявку в университет")}
          onClose={() => setShowAddAppModal(false)}
        >
          <form className={styles.formStack} onSubmit={handleCreateApplication}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}

            <div className={styles.formField}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <label>{tr("University (from Shared Catalog) *", "Университет из каталога *")}</label>
                {isAdmin && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => {
                      setModalError("");
                      setShowCreateUniModal(true);
                    }}
                  >
                    <Plus size={12} />
                    {tr("New catalog university", "Новый вуз в каталог")}
                  </button>
                )}
              </div>
              {catalog.length === 0 ? (
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "#b45309" }}>
                  {isAdmin
                    ? tr("No universities in catalog yet. Click 'New catalog university' above to add one.", "Каталог вузов пуст. Нажмите «Новый вуз в каталог» выше.")
                    : tr("No universities in catalog yet. Ask Admin to add universities to the catalog.", "Каталог вузов пуст. Попросите администратора добавить вузы.")}
                </p>
              ) : (
                <select
                  required
                  value={appForm.universityId}
                  onChange={(e) =>
                    setAppForm((p) => ({ ...p, universityId: e.target.value, programId: "" }))
                  }
                >
                  {catalog.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.country})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {selectedCatalogUni?.programs?.length > 0 && (
              <div className={styles.formField}>
                <label>{tr("Catalog Program (optional)", "Программа из каталога")}</label>
                <select
                  value={appForm.programId}
                  onChange={(e) => setAppForm((p) => ({ ...p, programId: e.target.value }))}
                >
                  <option value="">{tr("Custom / unspecified", "Указать вручную")}</option>
                  {selectedCatalogUni.programs.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Intended Program", "Целевая программа")}</label>
                <input
                  value={appForm.intendedProgramName}
                  onChange={(e) =>
                    setAppForm((p) => ({ ...p, intendedProgramName: e.target.value }))
                  }
                  placeholder="B.S. in Computer Science"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Major", "Специальность")}</label>
                <input
                  value={appForm.major}
                  onChange={(e) => setAppForm((p) => ({ ...p, major: e.target.value }))}
                  placeholder="Computer Science"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Application Type", "Тип подачи")}</label>
                <select
                  value={appForm.applicationType}
                  onChange={(e) =>
                    setAppForm((p) => ({ ...p, applicationType: e.target.value }))
                  }
                >
                  {APPLICATION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Admission Cycle", "Цикл поступления")}</label>
                <select
                  value={appForm.admissionCycleId}
                  onChange={(e) =>
                    setAppForm((p) => ({ ...p, admissionCycleId: e.target.value }))
                  }
                >
                  <option value="">{tr("Default", "По умолчанию")}</option>
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Deadline", "Дедлайн")}</label>
                <input
                  type="date"
                  value={appForm.deadlineAt}
                  onChange={(e) => setAppForm((p) => ({ ...p, deadlineAt: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <select
                  value={appForm.status}
                  onChange={(e) => setAppForm((p) => ({ ...p, status: e.target.value }))}
                >
                  {APPLICATION_STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Student-Visible Notes", "Заметки (видны студенту)")}</label>
              <textarea
                rows={2}
                value={appForm.notes}
                onChange={(e) => setAppForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>

            <div className={styles.formField}>
              <label>{tr("Internal Staff Notes (hidden from student)", "Внутренние заметки (скрыты от студента)")}</label>
              <textarea
                rows={2}
                value={appForm.internalNotes}
                onChange={(e) => setAppForm((p) => ({ ...p, internalNotes: e.target.value }))}
              />
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowAddAppModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy || !appForm.universityId}
              >
                {busy ? tr("Creating...", "Создание...") : tr("Create Application", "Добавить заявку")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin Quick Add Catalog University Modal */}
      {showCreateUniModal && isAdmin && (
        <Modal
          title={tr("Add University to Shared Catalog", "Добавить университет в общий каталог")}
          onClose={() => setShowCreateUniModal(false)}
        >
          <form className={styles.formStack} onSubmit={handleCreateCatalogUniversity}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("University Name *", "Название вуза *")}</label>
              <input
                required
                value={uniForm.name}
                onChange={(e) => setUniForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Stanford University"
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Country *", "Страна *")}</label>
                <input
                  required
                  value={uniForm.country}
                  onChange={(e) => setUniForm((p) => ({ ...p, country: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("City", "Город")}</label>
                <input
                  value={uniForm.city}
                  onChange={(e) => setUniForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Website URL", "Сайт")}</label>
              <input
                type="url"
                value={uniForm.website}
                onChange={(e) => setUniForm((p) => ({ ...p, website: e.target.value }))}
                placeholder="https://www.stanford.edu"
              />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={uniForm.financialAidAvailable}
                onChange={(e) =>
                  setUniForm((p) => ({ ...p, financialAidAvailable: e.target.checked }))
                }
              />
              {tr("Financial aid available", "Есть финансовая помощь")}
            </label>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowCreateUniModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Add to Catalog", "Добавить в каталог")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Application Modal */}
      {editAppTarget && (
        <Modal
          title={`${tr("Edit Application", "Редактировать заявку")}: ${editAppTarget.name}`}
          onClose={() => setEditAppTarget(null)}
        >
          <form className={styles.formStack} onSubmit={handleEditApplication}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Intended Program", "Программа")}</label>
                <input
                  value={editAppForm.intendedProgramName}
                  onChange={(e) =>
                    setEditAppForm((p) => ({ ...p, intendedProgramName: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Major", "Специальность")}</label>
                <input
                  value={editAppForm.major}
                  onChange={(e) => setEditAppForm((p) => ({ ...p, major: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Application Type", "Тип подачи")}</label>
                <select
                  value={editAppForm.applicationType}
                  onChange={(e) =>
                    setEditAppForm((p) => ({ ...p, applicationType: e.target.value }))
                  }
                >
                  {APPLICATION_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <select
                  value={editAppForm.status}
                  onChange={(e) => setEditAppForm((p) => ({ ...p, status: e.target.value }))}
                >
                  {(isStudent
                    ? APPLICATION_STATUS_OPTIONS.filter((o) =>
                        STUDENT_EDITABLE_APPLICATION_STATUSES.includes(o.value),
                      )
                    : APPLICATION_STATUS_OPTIONS
                  ).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              {!isStudent && (
                <div className={styles.formField}>
                  <label>{tr("Deadline", "Дедлайн")}</label>
                  <input
                    type="date"
                    value={editAppForm.deadlineAt}
                    onChange={(e) =>
                      setEditAppForm((p) => ({ ...p, deadlineAt: e.target.value }))
                    }
                  />
                </div>
              )}
            </div>
            <div className={styles.formField}>
              <label>{tr("Notes", "Заметки")}</label>
              <textarea
                rows={2}
                value={editAppForm.notes}
                onChange={(e) => setEditAppForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
            {!isStudent && (
              <div className={styles.formField}>
                <label>{tr("Internal Notes (Staff only)", "Внутренние заметки")}</label>
                <textarea
                  rows={2}
                  value={editAppForm.internalNotes}
                  onChange={(e) =>
                    setEditAppForm((p) => ({ ...p, internalNotes: e.target.value }))
                  }
                />
              </div>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditAppTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Readiness Review Modal */}
      {readinessTarget && (
        <Modal
          title={`${tr("Review Readiness", "Проверка готовности")}: ${readinessTarget.name}`}
          onClose={() => setReadinessTarget(null)}
        >
          <form className={styles.formStack} onSubmit={handleSaveReadiness}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Readiness Status", "Статус готовности")}</label>
              <select
                value={readinessStatus}
                onChange={(e) => setReadinessStatus(e.target.value)}
              >
                {READINESS_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.formField}>
              <label>{tr("Internal Review Note", "Внутренний комментарий")}</label>
              <textarea
                rows={3}
                value={readinessNotes}
                onChange={(e) => setReadinessNotes(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setReadinessTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Update Readiness", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Add Requirement Modal */}
      {addReqTarget && (
        <Modal
          title={`${tr("Add Requirement", "Добавить требование")}: ${addReqTarget.name}`}
          onClose={() => setAddReqTarget(null)}
        >
          <form className={styles.formStack} onSubmit={handleAddRequirement}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={reqForm.title}
                onChange={(e) => setReqForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Official Transcript / Personal Statement"
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Type *", "Тип *")}</label>
                <select
                  value={reqForm.requirementType}
                  onChange={(e) =>
                    setReqForm((p) => ({ ...p, requirementType: e.target.value }))
                  }
                >
                  {REQUIREMENT_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Due Date", "Срок")}</label>
                <input
                  type="date"
                  value={reqForm.dueAt}
                  onChange={(e) => setReqForm((p) => ({ ...p, dueAt: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Responsible Person", "Ответственный")}</label>
              <input
                value={reqForm.responsibleName}
                onChange={(e) => setReqForm((p) => ({ ...p, responsibleName: e.target.value }))}
                placeholder="Student / School Counselor"
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setAddReqTarget(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Adding...", "Добавление...") : tr("Add Requirement", "Добавить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Review Requirement Modal */}
      {reviewReqModal && (
        <Modal
          title={
            reviewReqModal.decision === "APPROVED"
              ? tr("Approve Requirement", "Одобрить требование")
              : tr("Request Requirement Revision", "Вернуть требование на доработку")
          }
          onClose={() => setReviewReqModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleReviewRequirement}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <p style={{ margin: 0, fontSize: 13.5, color: "#475569" }}>
              <strong>{reviewReqModal.req.title}</strong>
            </p>
            <div className={styles.formField}>
              <label>{tr("Review Feedback", "Комментарий проверки")}</label>
              <textarea
                rows={3}
                value={reviewReqFeedback}
                onChange={(e) => setReviewReqFeedback(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setReviewReqModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Submitting...", "Отправка...") : tr("Confirm", "Подтвердить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Submit Requirement Modal */}
      {submitReqModal && (
        <Modal
          title={tr("Submit Requirement for Review", "Отправить требование на проверку")}
          onClose={() => setSubmitReqModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleSubmitRequirement}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            <p style={{ margin: 0, fontSize: 13.5, color: "#475569" }}>
              <strong>{submitReqModal.req.title}</strong>
            </p>
            <div className={styles.formField}>
              <label>{tr("Submission Notes (optional)", "Комментарий к отправке (необязательно)")}</label>
              <textarea
                rows={3}
                value={submitReqNotes}
                onChange={(e) => setSubmitReqNotes(e.target.value)}
                placeholder={tr(
                  "Add notes or links for your curator...",
                  "Добавьте пояснения для куратора...",
                )}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setSubmitReqModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Submitting...", "Отправка...") : tr("Submit for Review", "Отправить на проверку")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Requirement Modal */}
      {editReqModal && (
        <Modal
          title={tr("Edit Requirement", "Редактировать требование")}
          onClose={() => setEditReqModal(null)}
        >
          <form className={styles.formStack} onSubmit={handleUpdateRequirement}>
            {modalError && <div style={{ color: "#b91c1c", fontSize: 13 }}>{modalError}</div>}
            {canManage && (
              <>
                <div className={styles.formField}>
                  <label>{tr("Title *", "Название *")}</label>
                  <input
                    required
                    value={editReqForm.title}
                    onChange={(e) => setEditReqForm((p) => ({ ...p, title: e.target.value }))}
                  />
                </div>
                <div className={styles.formGrid}>
                  <div className={styles.formField}>
                    <label>{tr("Requirement Type", "Тип требования")}</label>
                    <select
                      value={editReqForm.requirementType}
                      onChange={(e) =>
                        setEditReqForm((p) => ({ ...p, requirementType: e.target.value }))
                      }
                    >
                      {REQUIREMENT_TYPE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={styles.formField}>
                    <label>{tr("Due Date", "Срок")}</label>
                    <input
                      type="date"
                      value={editReqForm.dueAt}
                      onChange={(e) => setEditReqForm((p) => ({ ...p, dueAt: e.target.value }))}
                    />
                  </div>
                </div>
                <div className={styles.formGrid}>
                  <div className={styles.formField}>
                    <label>{tr("Responsible Person", "Ответственный")}</label>
                    <input
                      value={editReqForm.responsibleName}
                      onChange={(e) =>
                        setEditReqForm((p) => ({ ...p, responsibleName: e.target.value }))
                      }
                    />
                  </div>
                  <div className={styles.formField}>
                    <label>{tr("Status", "Статус")}</label>
                    <select
                      value={editReqForm.status}
                      onChange={(e) => setEditReqForm((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="PENDING">{tr("Pending", "Ожидает")}</option>
                      <option value="IN_PROGRESS">{tr("In Progress", "В процессе")}</option>
                      <option value="SUBMITTED">{tr("Submitted", "Отправлено")}</option>
                      <option value="WAIVED">{tr("Waived", "Освобождено")}</option>
                    </select>
                  </div>
                </div>
              </>
            )}
            {isStudent && (
              <div className={styles.formField}>
                <label>{tr("Progress Status", "Статус работы")}</label>
                <select
                  value={
                    editReqForm.status === "IN_PROGRESS" ? "IN_PROGRESS" : "PENDING"
                  }
                  onChange={(e) => setEditReqForm((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="PENDING">{tr("Pending", "Ожидает")}</option>
                  <option value="IN_PROGRESS">{tr("In Progress", "В процессе")}</option>
                </select>
              </div>
            )}
            <div className={styles.formField}>
              <label>{tr("Notes", "Заметки")}</label>
              <textarea
                rows={3}
                value={editReqForm.notes}
                onChange={(e) => setEditReqForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditReqModal(null)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
