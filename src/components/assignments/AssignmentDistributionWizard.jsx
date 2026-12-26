"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Layers,
  PencilLine,
  Search,
  Send,
  UserCheck,
  Users,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import GroupColorBadge from "../common/GroupColorBadge";
import CategoryQuickCreateRow from "../assignments/CategoryQuickCreateRow";
import TaskBankPicker from "../assignments/TaskBankPicker";
import GoalMilestoneLinkFields from "../assignments/GoalMilestoneLinkFields";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { PRIORITY_OPTIONS } from "../../lib/apiMappers";
import {
  dateTimeLocalToIso,
  defaultDateTimePlusDays,
  getEffectiveTimezone,
} from "../../lib/deadlineUtils";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import { goalsApi } from "../../lib/services/goalsApi";
import { studentsApi } from "../../lib/services/studentsApi";

/**
 * Unified Assignment Creator & Distributor for Admin, Curator & Mentor.
 * Supports:
 * - Creating a brand new assignment from scratch OR selecting a ready task from the Unified Task Bank
 * - Assigning to Everyone (ALL), Selected Students (INDIVIDUAL), or Student Groups (GROUPS)
 * - Linking directly to an existing Goal, existing Milestone, creating a new Milestone inline, or no linkage (for an individual student)
 */
export default function AssignmentDistributionWizard(props) {
  if (props.open === false) return null;
  const resolvedRole =
    props.role ||
    (typeof props.mode === "string" ? props.mode.toUpperCase() : "ADMIN");
  return <DirectAssignModalInner {...props} role={resolvedRole} />;
}

function DirectAssignModalInner({
  onClose,
  onSuccess,
  role = "ADMIN",
  categories = [],
  students = [],
  initialTemplate = null,
}) {
  const { user } = useAuth();
  const { lang, tr } = useLanguage();
  const isRu = lang === "ru";
  const viewerTimezone = useMemo(
    () => getEffectiveTimezone(user?.timezone),
    [user?.timezone],
  );

  const [groups, setGroups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Source: scratch vs Unified Task Bank
  const [selectedTemplate, setSelectedTemplate] = useState(initialTemplate);
  const [showTaskBank, setShowTaskBank] = useState(false);

  // Audience mode: ALL | INDIVIDUAL | GROUPS
  const [mode, setMode] = useState("INDIVIDUAL");
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [studentSearch, setStudentSearch] = useState("");

  // Single-student Goal & Milestone linkage
  const [goalsState, setGoalsState] = useState({ studentId: null, goals: [] });
  const [linkMode, setLinkMode] = useState("none"); // "none" | "goal" | "milestone" | "new_milestone"
  const [goalId, setGoalId] = useState("");
  const [milestoneId, setMilestoneId] = useState("");
  const [newMilestone, setNewMilestone] = useState({
    title: "",
    description: "",
    dueAt: "",
  });

  // Task fields
  const [title, setTitle] = useState(
    (isRu && initialTemplate?.titleRu) || initialTemplate?.title || "",
  );
  const [categoryId, setCategoryId] = useState(
    initialTemplate?.categoryId || categories[0]?.id || "",
  );
  const [localCategories, setLocalCategories] = useState(categories || []);
  const [newCatName, setNewCatName] = useState("");
  const [priority, setPriority] = useState(
    initialTemplate?.rawPriority || "MEDIUM",
  );
  const [defaultDeadlineAt, setDefaultDeadlineAt] = useState(() =>
    defaultDateTimePlusDays(initialTemplate?.defaultDays ?? 7, viewerTimezone),
  );
  const [description, setDescription] = useState(
    (isRu && initialTemplate?.descriptionRu) ||
      initialTemplate?.description ||
      "",
  );
  const [instructions, setInstructions] = useState(
    initialTemplate?.instructions || "",
  );
  const [submissionRequirements, setSubmissionRequirements] = useState(
    initialTemplate?.submissionFormat || "",
  );
  const [checklistText, setChecklistText] = useState(
    Array.isArray(initialTemplate?.checklist)
      ? initialTemplate.checklist.filter(Boolean).join("\n")
      : "",
  );
  const [personalInstruction, setPersonalInstruction] = useState("");
  const [allowResubmission, setAllowResubmission] = useState(true);

  useEffect(() => {
    let active = true;
    studentsApi
      .listGroups()
      .then((list) => {
        if (active) setGroups(list || []);
      })
      .catch(() => {
        if (active) setGroups([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const singleSelectedStudentId =
    mode === "INDIVIDUAL" && selectedStudentIds.length === 1
      ? selectedStudentIds[0]
      : null;

  const studentGoals =
    singleSelectedStudentId && goalsState.studentId === singleSelectedStudentId
      ? goalsState.goals
      : [];
  const loadingGoals = Boolean(
    singleSelectedStudentId && goalsState.studentId !== singleSelectedStudentId,
  );

  useEffect(() => {
    if (!singleSelectedStudentId) return;
    let active = true;
    goalsApi
      .listByStudent(singleSelectedStudentId)
      .then((res) => {
        if (active) {
          setGoalsState({
            studentId: singleSelectedStudentId,
            goals: res?.goals || [],
          });
        }
      })
      .catch(() => {
        if (active) {
          setGoalsState({ studentId: singleSelectedStudentId, goals: [] });
        }
      });
    return () => {
      active = false;
    };
  }, [singleSelectedStudentId]);

  const applyTemplateFromBank = (tpl) => {
    setSelectedTemplate(tpl);
    setTitle((isRu && tpl.titleRu) || tpl.title || "");
    if (tpl.categoryId) setCategoryId(tpl.categoryId);
    setPriority(tpl.rawPriority || "MEDIUM");
    setDefaultDeadlineAt(
      defaultDateTimePlusDays(tpl.defaultDays ?? 7, viewerTimezone),
    );
    setDescription((isRu && tpl.descriptionRu) || tpl.description || "");
    setInstructions(tpl.instructions || "");
    setSubmissionRequirements(tpl.submissionFormat || "");
    setChecklistText(
      Array.isArray(tpl.checklist) ? tpl.checklist.filter(Boolean).join("\n") : "",
    );
    setShowTaskBank(false);
  };

  const clearTemplateSelection = () => {
    setSelectedTemplate(null);
  };

  const activeStudents = useMemo(
    () => students.filter((s) => !s.isArchived),
    [students],
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return activeStudents;
    return activeStudents.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q) ||
        (s.targetCountry || s.country || "").toLowerCase().includes(q),
    );
  }, [activeStudents, studentSearch]);

  const resetGoalLinkage = () => {
    setLinkMode("none");
    setGoalId("");
    setMilestoneId("");
    setNewMilestone({ title: "", description: "", dueAt: "" });
  };

  const toggleStudent = (id) => {
    resetGoalLinkage();
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleGroup = (id) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const linkValid =
    !singleSelectedStudentId ||
    linkMode === "none" ||
    (linkMode === "goal" && Boolean(goalId)) ||
    (linkMode === "milestone" && Boolean(goalId) && Boolean(milestoneId)) ||
    (linkMode === "new_milestone" &&
      Boolean(goalId) &&
      newMilestone.title.trim().length > 0);

  const canSubmit =
    title.trim().length > 0 &&
    Boolean(defaultDeadlineAt) &&
    linkValid &&
    (mode === "ALL"
      ? activeStudents.length > 0
      : mode === "GROUPS"
        ? selectedGroupIds.length > 0
        : selectedStudentIds.length > 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError("");
    setBusy(true);
    try {
      const checklist = checklistText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      const linkPayload =
        singleSelectedStudentId && linkMode === "goal" && goalId
          ? { goalId }
          : singleSelectedStudentId && linkMode === "milestone" && goalId && milestoneId
            ? { goalId, milestoneId }
            : singleSelectedStudentId &&
                linkMode === "new_milestone" &&
                goalId &&
                newMilestone.title.trim()
              ? {
                  goalId,
                  newMilestone: {
                    goalId,
                    title: newMilestone.title.trim(),
                    description: newMilestone.description.trim() || undefined,
                    dueAt: newMilestone.dueAt || undefined,
                  },
                }
              : {};

      const result = await assignmentsApi.distribute({
        mode,
        templateId: selectedTemplate?.id || undefined,
        title: title.trim(),
        description: description.trim() || undefined,
        instructions: instructions.trim() || undefined,
        submissionRequirements: submissionRequirements.trim() || undefined,
        checklist: checklist.length > 0 ? checklist : undefined,
        personalInstruction: personalInstruction.trim() || undefined,
        categoryId: categoryId || undefined,
        priority,
        defaultDeadlineAt: dateTimeLocalToIso(defaultDeadlineAt, viewerTimezone),
        allowResubmission,
        skipDuplicates: true,
        groupIds: mode === "GROUPS" ? selectedGroupIds : undefined,
        studentIds: mode === "INDIVIDUAL" ? selectedStudentIds : undefined,
        ...linkPayload,
      });
      onSuccess?.(result);
      onClose?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not assign task.", "Не удалось выдать задание."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={tr("Create & Assign Task", "Создать и назначить задание")}
      subtitle={
        role === "CURATOR" || role === "MENTOR"
          ? tr(
              "Create from scratch or pick from the Unified Task Bank, then link to a Goal/Milestone or assign to groups/students.",
              "Создайте задание с нуля или выберите из единого банка заданий, привяжите к цели/этапу или назначьте группе.",
            )
          : tr(
              "Create from scratch or pick from the Unified Task Bank, optionally link to a Goal or Milestone.",
              "Создайте задание с нуля или выберите из единого банка заданий, при необходимости привязав к цели или этапу.",
            )
      }
      maxWidth={760}
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Task Source Banner / Unified Task Bank Switcher */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            padding: "10px 12px",
            borderRadius: 12,
            background: selectedTemplate
              ? "var(--wise-info-bg)"
              : "var(--wise-surface-alt)",
            border: selectedTemplate
              ? "1px solid var(--wise-info-border)"
              : "1px solid var(--wise-border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            {selectedTemplate ? (
              <>
                <BookOpen size={15} color="var(--wise-info-text)" />
                <span>
                  {tr("From Task Bank:", "Из банка заданий:")}{" "}
                  <strong>{selectedTemplate.title}</strong>{" "}
                  <span style={{ color: "var(--wise-muted)", fontSize: 12 }}>
                    ({tr("original template stays intact", "исходная запись в банке сохранится")})
                  </span>
                </span>
              </>
            ) : (
              <>
                <PencilLine size={15} color="var(--wise-muted)" />
                <span>
                  {tr("Creating a custom assignment from scratch", "Создание нового задания с нуля")}
                </span>
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={showTaskBank ? styles.primaryButton : styles.smallButton}
              onClick={() => setShowTaskBank((p) => !p)}
            >
              <BookOpen size={13} />
              {showTaskBank
                ? tr("Hide Task Bank", "Скрыть банк")
                : selectedTemplate
                  ? tr("Change from Task Bank", "Выбрать другое из банка")
                  : tr("Choose from Task Bank", "Выбрать из банка заданий")}
            </button>
            {selectedTemplate && (
              <button
                type="button"
                className={styles.smallButton}
                onClick={clearTemplateSelection}
                title={tr("Detach from template and keep custom fields", "Отвязать от шаблона")}
              >
                <X size={13} /> {tr("Custom", "С нуля")}
              </button>
            )}
          </div>
        </div>

        {showTaskBank && (
          <TaskBankPicker
            open={showTaskBank}
            selectedTemplateId={selectedTemplate?.id || null}
            onSelect={applyTemplateFromBank}
            onClose={() => setShowTaskBank(false)}
          />
        )}

        {error && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              background: "var(--wise-danger-bg)",
              border: "1px solid var(--wise-danger-border)",
              color: "var(--wise-danger-text)",
              fontSize: 13,
              display: "flex",
              gap: 8,
              alignItems: "center",
            }}
          >
            <AlertTriangle size={15} />
            <span>{error}</span>
          </div>
        )}

        {/* Audience Selector */}
        <div>
          <label
            style={{
              display: "block",
              fontSize: 12.5,
              fontWeight: 700,
              color: "var(--wise-text-secondary)",
              marginBottom: 8,
            }}
          >
            {tr("Assign To *", "Кому назначить *")}
          </label>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: 8,
            }}
          >
            {[
              {
                id: "INDIVIDUAL",
                icon: UserCheck,
                label: tr("Selected Students", "Выбранным студентам"),
                sub: tr(`${selectedStudentIds.length} selected`, `Выбрано: ${selectedStudentIds.length}`),
              },
              {
                id: "GROUPS",
                icon: Layers,
                label: tr("By Student Group", "По группе"),
                sub: tr(`${selectedGroupIds.length} group(s)`, `Групп: ${selectedGroupIds.length}`),
              },
              {
                id: "ALL",
                icon: Users,
                label: tr("Assign for Everyone", "Назначить всем"),
                sub: tr(`${activeStudents.length} active student(s)`, `Активных студентов: ${activeStudents.length}`),
              },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  style={{
                    textAlign: "left",
                    padding: "11px 12px",
                    borderRadius: 12,
                    border: active ? "2px solid var(--wise-accent)" : "1px solid var(--wise-border)",
                    background: active ? "var(--wise-info-bg)" : "var(--wise-surface)",
                    cursor: "pointer",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      fontWeight: 700,
                      fontSize: 13,
                      color: active ? "var(--wise-info-text)" : "var(--wise-navy)",
                    }}
                  >
                    <Icon size={15} />
                    {opt.label}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 3 }}>
                    {opt.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Individual student selector */}
        {mode === "INDIVIDUAL" && (
          <div
            style={{
              border: "1px solid var(--wise-border)",
              borderRadius: 12,
              padding: 12,
              background: "var(--wise-surface-alt)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
              <div className={styles.searchInputWrap} style={{ flex: 1, minWidth: 160 }}>
                <Search size={14} />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder={tr("Search student...", "Поиск студента...")}
                />
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => setSelectedStudentIds(activeStudents.map((s) => s.id))}
                >
                  {tr("Select all", "Выбрать всех")}
                </button>
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => setSelectedStudentIds([])}
                >
                  {tr("Clear", "Сбросить")}
                </button>
              </div>
            </div>
            <div style={{ maxHeight: 160, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              {filteredStudents.length === 0 ? (
                <p style={{ margin: 4, fontSize: 12.5, color: "var(--wise-muted)" }}>
                  {tr("No students found.", "Студенты не найдены.")}
                </p>
              ) : (
                filteredStudents.map((stu) => {
                  const checked = selectedStudentIds.includes(stu.id);
                  return (
                    <label
                      key={stu.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 10px",
                        borderRadius: 8,
                        background: checked ? "var(--wise-info-bg)" : "var(--wise-surface)",
                        border: `1px solid ${checked ? "var(--wise-info-border)" : "var(--wise-border)"}`,
                        cursor: "pointer",
                        fontSize: 13,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudent(stu.id)}
                      />
                      <strong>{stu.name}</strong>
                      <span style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>{stu.email}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Single-student Goal & Milestone Linkage */}
        {singleSelectedStudentId && (
          <GoalMilestoneLinkFields
            goals={studentGoals}
            loadingGoals={loadingGoals}
            linkMode={linkMode}
            onLinkModeChange={setLinkMode}
            goalId={goalId}
            onGoalIdChange={setGoalId}
            milestoneId={milestoneId}
            onMilestoneIdChange={setMilestoneId}
            newMilestone={newMilestone}
            onNewMilestoneChange={setNewMilestone}
            allowNewMilestone
          />
        )}

        {/* Group selector */}
        {mode === "GROUPS" && (
          <div
            style={{
              border: "1px solid var(--wise-border)",
              borderRadius: 12,
              padding: 12,
              background: "var(--wise-surface-alt)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              maxHeight: 160,
              overflowY: "auto",
            }}
          >
            {groups.length === 0 ? (
              <p style={{ margin: 4, fontSize: 12.5, color: "var(--wise-muted)" }}>
                {tr("No student groups yet.", "Групп пока нет.")}
              </p>
            ) : (
              groups.map((g) => {
                const checked = selectedGroupIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "7px 10px",
                      borderRadius: 8,
                      background: checked ? "var(--wise-info-bg)" : "var(--wise-surface)",
                      border: `1px solid ${checked ? "var(--wise-info-border)" : "var(--wise-border)"}`,
                      cursor: "pointer",
                      fontSize: 13,
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGroup(g.id)}
                      />
                      {g.parentGroup?.name && (
                        <span style={{ fontSize: 11, color: "var(--wise-muted)" }}>
                          {g.parentGroup.name} ↳
                        </span>
                      )}
                      <GroupColorBadge name={g.name} color={g.color} compact />
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {g.category || "General"}
                      </span>
                    </span>
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {g.memberCount ?? g.membersCount ?? (g.members || []).length} {tr("students", "студ.")}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        )}

        {/* Task Details */}
        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label>{tr("Assignment Title *", "Название задания *")}</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr("e.g., Personal Statement Draft #1", "Напр., Черновик Personal Statement #1")}
            />
          </div>

          <div className={styles.formGroup}>
            <label>{tr("Category", "Категория")}</label>
            <WiseSelect
              value={categoryId}
              onChange={setCategoryId}
              placeholder={tr("Select category", "Выберите категорию")}
              options={[
                { value: "", label: tr("General", "Общая") },
                ...localCategories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <CategoryQuickCreateRow
              value={newCatName}
              onChange={setNewCatName}
              placeholder={tr("Or create new category...", "Или новая категория...")}
              addLabel={tr("Add", "Добавить")}
              disabled={busy}
              onAdd={async () => {
                if (!newCatName.trim()) return;
                setBusy(true);
                setError("");
                try {
                  const created = await assignmentsApi.createCategory({ name: newCatName });
                  setLocalCategories((prev) => [...prev, created]);
                  setCategoryId(created.id);
                  setNewCatName("");
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : tr("Failed to create category.", "Ошибка создания категории."),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label>{tr("Deadline (Date & Time) *", "Дедлайн (дата и время) *")}</label>
            <input
              type="datetime-local"
              required
              value={defaultDeadlineAt}
              onChange={(e) => setDefaultDeadlineAt(e.target.value)}
            />
            <span style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 3 }}>
              {tr("Timezone:", "Часовой пояс:")} {viewerTimezone}
            </span>
          </div>

          <div className={styles.formGroup}>
            <label>{tr("Priority", "Приоритет")}</label>
            <WiseSelect
              value={priority}
              onChange={setPriority}
              options={PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
        </div>

        <div className={styles.formGroup}>
          <label>{tr("Description", "Описание")}</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr("Brief overview of the assignment...", "Краткое описание задания...")}
          />
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label>{tr("Instructions (optional)", "Инструкции (опционально)")}</label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={tr("Step-by-step guidance...", "Пошаговые инструкции...")}
            />
          </div>
          <div className={styles.formGroup}>
            <label>{tr("Checklist (one item per line)", "Чек-лист (по пункту на строку)")}</label>
            <textarea
              rows={2}
              value={checklistText}
              onChange={(e) => setChecklistText(e.target.value)}
              placeholder={tr("Item 1\nItem 2", "Пункт 1\nПункт 2")}
            />
          </div>
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label>{tr("Submission Requirements", "Формат сдачи")}</label>
            <input
              type="text"
              value={submissionRequirements}
              onChange={(e) => setSubmissionRequirements(e.target.value)}
              placeholder={tr("e.g., Google Docs link or PDF", "Напр., ссылка на Google Docs или PDF")}
            />
          </div>
          <div className={styles.formGroup}>
            <label>{tr("Personal Note (optional)", "Персональная заметка (опционально)")}</label>
            <input
              type="text"
              value={personalInstruction}
              onChange={(e) => setPersonalInstruction(e.target.value)}
              placeholder={tr("Any tailored tips for this student...", "Персональные рекомендации...")}
            />
          </div>
        </div>

        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={allowResubmission}
            onChange={(e) => setAllowResubmission(e.target.checked)}
          />
          {tr("Allow student resubmissions after revision feedback", "Разрешить повторную сдачу после доработки")}
        </label>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
            disabled={busy}
          >
            {tr("Cancel", "Отмена")}
          </button>
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={busy || !canSubmit}
          >
            <Send size={14} />
            {busy
              ? tr("Assigning...", "Назначаем...")
              : mode === "ALL"
                ? tr(`Assign to Everyone (${activeStudents.length})`, `Назначить всем (${activeStudents.length})`)
                : mode === "GROUPS"
                  ? tr(`Assign to Groups (${selectedGroupIds.length})`, `Назначить группам (${selectedGroupIds.length})`)
                  : tr(`Assign to Selected (${selectedStudentIds.length})`, `Назначить выбранным (${selectedStudentIds.length})`)}
          </button>
        </div>
      </form>
    </Modal>
  );
}
