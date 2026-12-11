"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Layers,
  Search,
  Send,
  UserCheck,
  Users,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import GroupColorBadge from "../common/GroupColorBadge";
import CategoryQuickCreateRow from "../assignments/CategoryQuickCreateRow";
import { useLanguage } from "../../i18n/LanguageContext";
import { PRIORITY_OPTIONS } from "../../lib/apiMappers";
import { defaultDatePlusDays } from "../../lib/payloadUtils";
import { assignmentsApi } from "../../lib/services/assignmentsApi";
import { studentsApi } from "../../lib/services/studentsApi";

/**
 * Clean direct Assignment Creator & Distributor for Admin & Curator.
 * Supports:
 * - Assign to Everyone (ALL active / assigned students)
 * - Assign to Selected Students (INDIVIDUAL)
 * - Assign to Group (GROUPS)
 */
export default function AssignmentDistributionWizard(props) {
  if (!props.open) return null;
  return <DirectAssignModalInner {...props} />;
}

function DirectAssignModalInner({
  onClose,
  onSuccess,
  role = "ADMIN",
  categories = [],
  students = [],
  initialTemplate = null,
}) {
  const { tr } = useLanguage();

  const [groups, setGroups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Audience mode: ALL | INDIVIDUAL | GROUPS
  const [mode, setMode] = useState("ALL");
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [studentSearch, setStudentSearch] = useState("");

  // Task fields
  const [title, setTitle] = useState(initialTemplate?.title || "");
  const [categoryId, setCategoryId] = useState(
    initialTemplate?.categoryId || categories[0]?.id || "",
  );
  const [localCategories, setLocalCategories] = useState(categories || []);
  const [newCatName, setNewCatName] = useState("");
  const [priority, setPriority] = useState(
    initialTemplate?.rawPriority || "MEDIUM",
  );
  const [defaultDeadlineAt, setDefaultDeadlineAt] = useState(
    defaultDatePlusDays(initialTemplate?.defaultDays ?? 7),
  );
  const [description, setDescription] = useState(
    initialTemplate?.instructions || initialTemplate?.description || "",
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

  const toggleStudent = (id) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleGroup = (id) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const canSubmit =
    title.trim().length > 0 &&
    Boolean(defaultDeadlineAt) &&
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
      const result = await assignmentsApi.distribute({
        mode,
        templateId: initialTemplate?.id || undefined,
        title: title.trim(),
        description: description.trim() || undefined,
        personalInstruction: personalInstruction.trim() || undefined,
        categoryId: categoryId || undefined,
        priority,
        defaultDeadlineAt,
        allowResubmission,
        skipDuplicates: true,
        groupIds: mode === "GROUPS" ? selectedGroupIds : undefined,
        studentIds: mode === "INDIVIDUAL" ? selectedStudentIds : undefined,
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
      title={tr("Assign New Task", "Выдать задание")}
      subtitle={
        role === "CURATOR"
          ? tr(
              "Assign directly to all of your students, specific students, or a group.",
              "Назначьте задание сразу всем вашим студентам, выбранным студентам или группе.",
            )
          : tr(
              "Assign directly to everyone, selected students, or a student group.",
              "Назначьте задание всем активным студентам, выбранным студентам или группе.",
            )
      }
      maxWidth={680}
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {initialTemplate && (
          <div
            style={{
              padding: "9px 12px",
              borderRadius: 10,
              background: "var(--wise-accent-soft, #eaf0fa)",
              border: "1px solid var(--wise-border, #dce5f2)",
              color: "var(--wise-accent, #183666)",
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {tr(
              `Using template "${initialTemplate.title}" — customize any field below before assigning.`,
              `Шаблон «${initialTemplate.title}» — вы можете изменить любые поля перед назначением.`,
            )}
          </div>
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
                id: "ALL",
                icon: Users,
                label: tr("Assign for Everyone", "Назначить всем"),
                sub: tr(`${activeStudents.length} active student(s)`, `Активных студентов: ${activeStudents.length}`),
              },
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
            <label>{tr("Due Date *", "Дедлайн *")}</label>
            <input
              type="date"
              required
              value={defaultDeadlineAt}
              onChange={(e) => setDefaultDeadlineAt(e.target.value)}
            />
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
          <label>{tr("Description & Requirements", "Описание и требования")}</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={tr("Describe what the student needs to submit...", "Опишите, что студент должен сдать...")}
          />
        </div>

        <div className={styles.formGroup}>
          <label>{tr("Personal Note / Instructions (optional)", "Доп. инструкции (опционально)")}</label>
          <input
            type="text"
            value={personalInstruction}
            onChange={(e) => setPersonalInstruction(e.target.value)}
            placeholder={tr("Any special formatting or tips...", "Формат файла, советы...")}
          />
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
