"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ClipboardList,
  Clock3,
  CheckCircle2,
  AlertCircle,
  Search,
  Plus,
  Pencil,
  Users,
  Eye,
  Archive,
  FileText,
  Copy,
  History,
  FolderPlus,
  ExternalLink,
  Layers,
  Send,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const assignmentStatuses = [
  "All",
  "Assigned",
  "In Progress",
  "Submitted",
  "Under Review",
  "Revision Required",
  "Approved",
  "Overdue",
];

export default function AdminAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminAssignmentsContent />
    </Suspense>
  );
}

function AdminAssignmentsContent() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status");
  const {
    assignments,
    assignmentTemplates,
    assignmentHistory,
    students,
    curators,
    goals,
    settings,
    addAssignmentTemplate,
    updateAssignmentTemplate,
    duplicateAssignmentTemplate,
    archiveAssignmentTemplate,
    addAssignmentCategory,
    assignTaskToStudents,
    updateAssignment,
    archiveAssignment,
    reviewAssignment,
  } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const [viewTab, setViewTab] = useState("assigned"); // 'assigned' | 'templates' | 'history'
  const [statusFilter, setStatusFilter] = useState(
    initialStatus && assignmentStatuses.includes(initialStatus)
      ? initialStatus
      : "All",
  );
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");

  // Category modal
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  // Template Create/Edit Modal
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [templateForm, setTemplateForm] = useState({
    title: "",
    description: "",
    category: "Essay Writing",
    priority: "Medium",
    defaultDays: 7,
  });

  // Assign from Template / Custom Modal (per-student deadline, personal instruction, group select, goal link)
  const [showAssignWizard, setShowAssignWizard] = useState(false);
  const [wizardForm, setWizardForm] = useState({
    templateId: "",
    title: "",
    description: "",
    category: "Essay Writing",
    priority: "Medium",
    curatorId: "",
    goalId: "",
    defaultDeadline: "2026-12-18",
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [studentConfigs, setStudentConfigs] = useState({}); // { [stuId]: { deadline, personalInstruction } }

  // Edit single student assignment (isolated — does NOT affect others)
  const [editAssignmentTarget, setEditAssignmentTarget] = useState(null);
  const [editAsgForm, setEditAsgForm] = useState({
    title: "",
    description: "",
    personalInstruction: "",
    category: "Essay Writing",
    curatorId: "",
    goalId: "",
    priority: "Medium",
    deadline: "",
    status: "Assigned",
  });

  // Review Submission Modal
  const [submissionTarget, setSubmissionTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");

  // Archive Confirmation
  const [archiveConfirm, setArchiveConfirm] = useState(null); // { kind: 'assignment' | 'template', item }

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === "Active"),
    [students],
  );

  const visibleAssignments = useMemo(
    () => assignments.filter((a) => Boolean(a.archived) === showArchived),
    [assignments, showArchived],
  );

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleAssignments.filter((item) => {
      const stuId = item.studentId || item.assignedStudentIds?.[0];
      const stuName = students.find((s) => s.id === stuId)?.name || "";
      const matchesStatus =
        statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        stuName.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [visibleAssignments, students, statusFilter, search]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignmentTemplates
      .filter((t) => Boolean(t.archived) === showArchived)
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q),
      );
  }, [assignmentTemplates, showArchived, search]);

  const activePool = assignments.filter((a) => !a.archived);
  const counts = {
    total: activePool.length,
    pending: activePool.filter((a) =>
      ["Submitted", "Under Review", "Revision Required"].includes(a.status),
    ).length,
    approved: activePool.filter((a) => a.status === "Approved").length,
    overdue: activePool.filter((a) => a.status === "Overdue").length,
  };

  function openCreateTemplate() {
    setEditingTemplate(null);
    setTemplateForm({
      title: "",
      description: "",
      category: settings.assignmentCategories[0] || "Essay Writing",
      priority: "Medium",
      defaultDays: 7,
    });
    setShowTemplateModal(true);
  }

  function openEditTemplate(tpl) {
    setEditingTemplate(tpl);
    setTemplateForm({
      title: tpl.title,
      description: tpl.description || "",
      category: tpl.category,
      priority: tpl.priority,
      defaultDays: tpl.defaultDays || 7,
    });
    setShowTemplateModal(true);
  }

  function openAssignWizard(tpl = null) {
    const defaultDl = "2026-12-18";
    setWizardForm({
      templateId: tpl?.id || "",
      title: tpl?.title || "",
      description: tpl?.description || "",
      category: tpl?.category || settings.assignmentCategories[0] || "Essay Writing",
      priority: tpl?.priority || "Medium",
      curatorId: "",
      goalId: "",
      defaultDeadline: defaultDl,
    });
    setSelectedStudentIds([]);
    setStudentConfigs({});
    setShowAssignWizard(true);
  }

  function toggleStudentSelection(stuId) {
    setSelectedStudentIds((prev) => {
      if (prev.includes(stuId)) {
        return prev.filter((id) => id !== stuId);
      }
      setStudentConfigs((cfgs) => ({
        ...cfgs,
        [stuId]: cfgs[stuId] || {
          deadline: wizardForm.defaultDeadline,
          personalInstruction: "",
        },
      }));
      return [...prev, stuId];
    });
  }

  function selectGroupStudents(groupName) {
    const groupIds = activeStudents
      .filter((s) => s.group === groupName)
      .map((s) => s.id);
    setSelectedStudentIds((prev) => {
      const merged = Array.from(new Set([...prev, ...groupIds]));
      setStudentConfigs((cfgs) => {
        const next = { ...cfgs };
        merged.forEach((id) => {
          if (!next[id]) {
            next[id] = {
              deadline: wizardForm.defaultDeadline,
              personalInstruction: "",
            };
          }
        });
        return next;
      });
      return merged;
    });
  }

  function openEditAssignment(item) {
    setEditAssignmentTarget(item);
    setEditAsgForm({
      title: item.title,
      description: item.description || "",
      personalInstruction: item.personalInstruction || "",
      category: item.category,
      curatorId: item.curatorId || "",
      goalId: item.goalId || "",
      priority: item.priority,
      deadline: item.deadline,
      status: item.status,
    });
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("CURRICULUM, TEMPLATES & SUBMISSIONS", "УЧЕБНЫЙ ПЛАН, ШАБЛОНЫ И РАБОТЫ")}
          </div>
          <h1>{tr("Assignments Library", "Библиотека заданий")}</h1>
          <p>
            {tr(
              "Manage reusable templates, custom categories, individual student assignments, deadlines, and multi-attempt reviews.",
              "Управляйте шаблонами, категориями, персональными заданиями студентов, дедлайнами и проверкой попыток.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowCategoryModal(true)}
          >
            <FolderPlus size={15} />
            {tr("New Category", "Новая категория")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowArchived((p) => !p)}
          >
            <Archive size={15} />
            {showArchived ? tr("Show Active", "Показать активные") : tr("Archived", "Архив")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={openCreateTemplate}
          >
            <Layers size={15} />
            {tr("New Template", "Новый шаблон")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => openAssignWizard(null)}
          >
            <Plus size={16} />
            {tr("Assign Task", "Назначить задание")}
          </button>
        </div>
      </section>

      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Assigned Tasks", "Назначенные задания")}</span>
            <strong>{counts.total}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Review", "Ожидают проверки")}</span>
            <strong>{counts.pending}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Approved", "Одобрено")}</span>
            <strong>{counts.approved}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue", "Просрочено")}</span>
            <strong>{counts.overdue}</strong>
          </div>
        </div>
      </section>

      {/* Main View Switcher */}
      <div className={styles.tabsBar} role="tablist" aria-label={tr("Assignments views", "Разделы заданий")}>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "assigned"}
          className={`${styles.tabBtn} ${
            viewTab === "assigned" ? styles.tabBtnActive : ""
          }`}
          onClick={() => setViewTab("assigned")}
        >
          <ClipboardList size={15} />
          {tr("Assigned Tasks", "Назначенные задания")} ({visibleAssignments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "templates"}
          className={`${styles.tabBtn} ${
            viewTab === "templates" ? styles.tabBtnActive : ""
          }`}
          onClick={() => setViewTab("templates")}
        >
          <Layers size={15} />
          {tr("Templates Library", "Библиотека шаблонов")} ({filteredTemplates.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "history"}
          className={`${styles.tabBtn} ${
            viewTab === "history" ? styles.tabBtnActive : ""
          }`}
          onClick={() => setViewTab("history")}
        >
          <History size={15} />
          {tr("Assignment History", "История назначений")} ({assignmentHistory.length})
        </button>
      </div>

      {/* VIEW 1: ASSIGNED TASKS */}
      {viewTab === "assigned" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div className={styles.filterGroup}>
              {assignmentStatuses.map((tab) => {
                const count =
                  tab === "All"
                    ? visibleAssignments.length
                    : visibleAssignments.filter((a) => a.status === tab).length;
                return (
                  <button
                    key={tab}
                    type="button"
                    className={`${styles.filterPill} ${
                      statusFilter === tab ? styles.filterPillActive : ""
                    }`}
                    onClick={() => setStatusFilter(tab)}
                  >
                    {translateStatus(tab)}
                    <span className={styles.filterCount}>{count}</span>
                  </button>
                );
              })}
            </div>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search title, category, student...", "Поиск по названию, категории, студенту...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {filteredAssignments.length === 0 ? (
            <div className={styles.emptyState}>
              <ClipboardList size={30} />
              <h3>{tr("No assignments in this view", "В этом разделе нет заданий")}</h3>
              <p>{tr("Change status filter or assign a new task.", "Измените фильтр статуса или назначьте новое задание.")}</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Task & Personal Instruction", "Задание и личные инструкции")}</th>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Category & Goal", "Категория и цель")}</th>
                    <th>{tr("Attempts", "Попытки")}</th>
                    <th>{tr("Deadline", "Дедлайн")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssignments.map((item) => {
                    const stuId = item.studentId || item.assignedStudentIds?.[0];
                    const stu = students.find((s) => s.id === stuId);
                    const cur = curators.find((c) => c.id === item.curatorId);
                    const linkedGoal = goals.find((g) => g.id === item.goalId);
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{item.title}</strong>
                            <span>
                              {item.personalInstruction
                                ? `${tr("Note", "Заметка")}: ${item.personalInstruction}`
                                : cur
                                  ? `${tr("Reviewer", "Проверяющий")}: ${cur.name}`
                                  : tr("No reviewer", "Нет проверяющего")}
                            </span>
                          </div>
                        </td>
                        <td>
                          {stu ? (
                            <Link
                              href={`/admin/students/${stu.id}`}
                              className={styles.viewAll}
                            >
                              {stu.name}
                            </Link>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>{tr("Unassigned", "Без студента")}</span>
                          )}
                        </td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{item.category}</strong>
                            <span>{linkedGoal ? linkedGoal.title : tr("No linked goal", "Без привязки к цели")}</span>
                          </div>
                        </td>
                        <td>{(item.submissions || []).length}</td>
                        <td>{item.deadline}</td>
                        <td>
                          <StatusBadge value={item.status} />
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => {
                                setSubmissionTarget(item);
                                setReviewFeedback(item.feedback || "");
                              }}
                            >
                              <Eye size={13} />
                              {tr("Review", "Проверить")}
                            </button>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("Edit student task (isolated)", "Редактировать задание студента")}
                              onClick={() => openEditAssignment(item)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className={`${styles.iconActionBtn} ${
                                !item.archived ? styles.iconActionDanger : ""
                              }`}
                              title={item.archived ? tr("Restore", "Восстановить") : tr("Archive assignment", "Архивировать задание")}
                              onClick={() =>
                                setArchiveConfirm({ kind: "assignment", item })
                              }
                            >
                              <Archive size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* VIEW 2: TEMPLATES LIBRARY */}
      {viewTab === "templates" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div style={{ fontSize: 13, color: "#64748b" }}>
              {tr(
                <>Editing a template does <strong>not</strong> modify already assigned student tasks.</>,
                <>Редактирование шаблона <strong>не</strong> изменяет уже выданные задания студентов.</>,
              )}
            </div>
            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder={tr("Search templates...", "Поиск шаблонов...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <div className={styles.emptyState}>
              <Layers size={30} />
              <h3>{tr("No templates in this view", "В этом разделе нет шаблонов")}</h3>
              <p>{tr("Create an assignment template to reuse across cohorts.", "Создайте шаблон задания для повторного использования.")}</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Template Title", "Название шаблона")}</th>
                    <th>{tr("Category", "Категория")}</th>
                    <th>{tr("Priority", "Приоритет")}</th>
                    <th>{tr("Default Window", "Срок по умолчанию")}</th>
                    <th>{tr("Updated", "Обновлено")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTemplates.map((tpl) => (
                    <tr key={tpl.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{tpl.title}</strong>
                          <span>{tpl.description}</span>
                        </div>
                      </td>
                      <td>{tpl.category}</td>
                      <td>
                        <StatusBadge value={tpl.priority} />
                      </td>
                      <td>{tpl.defaultDays} {tr("days", "дн.")}</td>
                      <td>{tpl.updatedAt}</td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => openAssignWizard(tpl)}
                          >
                            <Send size={13} />
                            {tr("Assign", "Назначить")}
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={tr("Copy template", "Копировать шаблон")}
                            onClick={() => duplicateAssignmentTemplate(tpl.id)}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={tr("Edit template", "Редактировать шаблон")}
                            onClick={() => openEditTemplate(tpl)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${
                              !tpl.archived ? styles.iconActionDanger : ""
                            }`}
                            title={tpl.archived ? tr("Restore template", "Восстановить шаблон") : tr("Archive template", "Архивировать шаблон")}
                            onClick={() =>
                              setArchiveConfirm({ kind: "template", item: tpl })
                            }
                          >
                            <Archive size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* VIEW 3: ASSIGNMENT HISTORY */}
      {viewTab === "history" && (
        <section className={styles.panelFlush}>
          <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>{tr("Assignment Distribution History", "История выдачи заданий")}</h2>
              <p>{tr("Audit log of tasks assigned to individual students and groups", "Журнал заданий, выданных студентам и группам")}</p>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Assignment / Template", "Задание / Шаблон")}</th>
                  <th>{tr("Assigned To", "Кому выдано")}</th>
                  <th>{tr("Assigned By", "Кем выдано")}</th>
                  <th>{tr("Deadline", "Дедлайн")}</th>
                  <th>{tr("Linked Goal", "Связанная цель")}</th>
                  <th>{tr("Timestamp", "Дата")}</th>
                </tr>
              </thead>
              <tbody>
                {assignmentHistory.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <strong>{h.templateTitle}</strong>
                    </td>
                    <td>{h.targetLabel}</td>
                    <td>{h.assignedBy}</td>
                    <td>{h.deadlineSummary}</td>
                    <td>{h.goalTitle || "—"}</td>
                    <td>{h.assignedAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* MODAL: Create Custom Category */}
      {showCategoryModal && (
        <Modal
          title={tr("Create Assignment Category", "Создать категорию заданий")}
          subtitle={tr(
            "Available immediately in templates and task assignments.",
            "Сразу доступна в шаблонах и при назначении заданий.",
          )}
          onClose={() => setShowCategoryModal(false)}
          maxWidth={420}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCategoryName.trim()) return;
              addAssignmentCategory(newCategoryName);
              setNewCategoryName("");
              setShowCategoryModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>{tr("Category Name *", "Название категории *")}</label>
              <input
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder={tr("e.g. Interview Prep", "напр. Подготовка к интервью")}
              />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
              {settings.assignmentCategories.map((c) => (
                <span key={c} className={`${styles.badge} ${styles.badgeMuted}`}>
                  {c}
                </span>
              ))}
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowCategoryModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {tr("Add Category", "Добавить категорию")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Create / Edit Template */}
      {showTemplateModal && (
        <Modal
          title={
            editingTemplate
              ? tr("Edit Assignment Template", "Редактировать шаблон")
              : tr("Create Assignment Template", "Создать шаблон задания")
          }
          subtitle={tr(
            "Changes only apply to future assignments created from this template.",
            "Изменения применяются только к новым заданиям из этого шаблона.",
          )}
          onClose={() => setShowTemplateModal(false)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!templateForm.title.trim()) return;
              if (editingTemplate) {
                updateAssignmentTemplate(editingTemplate.id, templateForm);
              } else {
                addAssignmentTemplate(templateForm);
              }
              setShowTemplateModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>{tr("Template Title *", "Название шаблона *")}</label>
              <input
                required
                value={templateForm.title}
                onChange={(e) =>
                  setTemplateForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={templateForm.category}
                  onChange={(e) =>
                    setTemplateForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {settings.assignmentCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Default Priority", "Приоритет по умолчанию")}</label>
                <select
                  value={templateForm.priority}
                  onChange={(e) =>
                    setTemplateForm((p) => ({ ...p, priority: e.target.value }))
                  }
                >
                  <option value="High">{translateStatus("High")}</option>
                  <option value="Medium">{translateStatus("Medium")}</option>
                  <option value="Low">{translateStatus("Low")}</option>
                </select>
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Default Duration (Days)", "Срок по умолчанию (дн.)")}</label>
              <input
                type="number"
                min="1"
                max="90"
                value={templateForm.defaultDays}
                onChange={(e) =>
                  setTemplateForm((p) => ({
                    ...p,
                    defaultDays: Number(e.target.value),
                  }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Base Instructions", "Базовые инструкции")}</label>
              <textarea
                value={templateForm.description}
                onChange={(e) =>
                  setTemplateForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowTemplateModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {editingTemplate ? tr("Save Template", "Сохранить шаблон") : tr("Create Template", "Создать шаблон")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Assign to Students / Groups with Individual Deadlines & Personal Instructions */}
      {showAssignWizard && (
        <Modal
          title={tr("Assign Task to Students or Groups", "Назначить задание студентам или группам")}
          subtitle={tr(
            "Each selected student receives an independent assignment with custom deadline & instruction.",
            "Каждый выбранный студент получит индивидуальное задание со своим дедлайном и комментарием.",
          )}
          onClose={() => setShowAssignWizard(false)}
          maxWidth={720}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!wizardForm.title.trim() || selectedStudentIds.length === 0) return;
              assignTaskToStudents({
                templateId: wizardForm.templateId,
                title: wizardForm.title,
                description: wizardForm.description,
                category: wizardForm.category,
                priority: wizardForm.priority,
                curatorId: wizardForm.curatorId,
                goalId: wizardForm.goalId,
                studentConfigs: selectedStudentIds.map((sid) => ({
                  studentId: sid,
                  deadline:
                    studentConfigs[sid]?.deadline || wizardForm.defaultDeadline,
                  personalInstruction:
                    studentConfigs[sid]?.personalInstruction || "",
                })),
              });
              setShowAssignWizard(false);
            }}
          >
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Load from Template (optional)", "Выбрать из шаблона (опционально)")}</label>
                <select
                  value={wizardForm.templateId}
                  onChange={(e) => {
                    const tpl = assignmentTemplates.find(
                      (t) => t.id === e.target.value,
                    );
                    if (tpl) {
                      setWizardForm((p) => ({
                        ...p,
                        templateId: tpl.id,
                        title: tpl.title,
                        description: tpl.description,
                        category: tpl.category,
                        priority: tpl.priority,
                      }));
                    } else {
                      setWizardForm((p) => ({ ...p, templateId: "" }));
                    }
                  }}
                >
                  <option value="">{tr("Custom Assignment", "Своё задание")}</option>
                  {assignmentTemplates
                    .filter((t) => !t.archived)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Link to Long-Term Goal", "Привязать к долгосрочной цели")}</label>
                <select
                  value={wizardForm.goalId}
                  onChange={(e) =>
                    setWizardForm((p) => ({ ...p, goalId: e.target.value }))
                  }
                >
                  <option value="">{tr("No goal linked", "Без привязки к цели")}</option>
                  {goals.map((g) => {
                    const stuName =
                      students.find((s) => s.id === g.studentId)?.name || "";
                    return (
                      <option key={g.id} value={g.id}>
                        {stuName}: {g.title}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Assignment Title *", "Название задания *")}</label>
              <input
                required
                value={wizardForm.title}
                onChange={(e) =>
                  setWizardForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={wizardForm.category}
                  onChange={(e) =>
                    setWizardForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {settings.assignmentCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>{tr("Default Deadline", "Дедлайн по умолчанию")}</label>
                <input
                  type="date"
                  value={wizardForm.defaultDeadline}
                  onChange={(e) =>
                    setWizardForm((p) => ({
                      ...p,
                      defaultDeadline: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Quick-Add by Student Group", "Быстрый выбор по группе")}</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {settings.groups.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    className={styles.smallButton}
                    onClick={() => selectGroupStudents(grp.name)}
                  >
                    <Users size={12} />
                    + {grp.name}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.formField}>
              <label>
                {tr(
                  `Select Students & Set Individual Deadlines / Personal Instructions (${selectedStudentIds.length} selected)`,
                  `Выберите студентов и задайте индивидуальные дедлайны / комментарии (выбрано: ${selectedStudentIds.length})`,
                )}
              </label>
              <div
                style={{
                  maxHeight: 230,
                  overflowY: "auto",
                  border: "1px solid #e8edf5",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {activeStudents.map((stu) => {
                  const checked = selectedStudentIds.includes(stu.id);
                  const cfg = studentConfigs[stu.id] || {
                    deadline: wizardForm.defaultDeadline,
                    personalInstruction: "",
                  };
                  return (
                    <div
                      key={stu.id}
                      style={{
                        padding: 10,
                        borderRadius: 9,
                        border: "1px solid #edf2f8",
                        background: checked ? "#f5f9ff" : "#ffffff",
                      }}
                    >
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleStudentSelection(stu.id)}
                          />
                          <strong style={{ fontSize: 13 }}>{stu.name}</strong>
                        </span>
                        <span style={{ fontSize: 11.5, color: "#7d8ba0" }}>
                          {stu.group}
                        </span>
                      </label>

                      {checked && (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "150px 1fr",
                            gap: 8,
                            marginTop: 8,
                          }}
                        >
                          <input
                            type="date"
                            aria-label={`Deadline for ${stu.name}`}
                            value={cfg.deadline}
                            onChange={(e) =>
                              setStudentConfigs((prev) => ({
                                ...prev,
                                [stu.id]: { ...cfg, deadline: e.target.value },
                              }))
                            }
                            style={{
                              height: 34,
                              padding: "0 8px",
                              borderRadius: 7,
                              border: "1px solid #d5e0f0",
                              fontSize: 12,
                            }}
                          />
                          <input
                            type="text"
                            placeholder={tr(`Personal instruction for ${stu.name}...`, `Личная инструкция для ${stu.name}...`)}
                            value={cfg.personalInstruction}
                            onChange={(e) =>
                              setStudentConfigs((prev) => ({
                                ...prev,
                                [stu.id]: {
                                  ...cfg,
                                  personalInstruction: e.target.value,
                                },
                              }))
                            }
                            style={{
                              height: 34,
                              padding: "0 10px",
                              borderRadius: 7,
                              border: "1px solid #d5e0f0",
                              fontSize: 12,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAssignWizard(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={selectedStudentIds.length === 0}
              >
                {tr(
                  `Assign to ${selectedStudentIds.length} Student${selectedStudentIds.length === 1 ? "" : "s"}`,
                  `Назначить (${selectedStudentIds.length} студ.)`,
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: Edit Single Student Assignment */}
      {editAssignmentTarget && (
        <Modal
          title={tr("Edit Student Assignment", "Редактировать задание студента")}
          subtitle={tr(
            "Changes apply only to this student's assignment and do not affect others.",
            "Изменения затронут только этого студента и не повлияют на остальных.",
          )}
          onClose={() => setEditAssignmentTarget(null)}
          maxWidth={540}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateAssignment(editAssignmentTarget.id, editAsgForm);
              setEditAssignmentTarget(null);
            }}
          >
            <div className={styles.formField}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                required
                value={editAsgForm.title}
                onChange={(e) =>
                  setEditAsgForm((p) => ({ ...p, title: e.target.value }))
                }
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Deadline", "Дедлайн")}</label>
                <input
                  type="date"
                  value={editAsgForm.deadline}
                  onChange={(e) =>
                    setEditAsgForm((p) => ({ ...p, deadline: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <select
                  value={editAsgForm.status}
                  onChange={(e) =>
                    setEditAsgForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  {assignmentStatuses
                    .filter((s) => s !== "All")
                    .map((s) => (
                      <option key={s} value={s}>
                        {translateStatus(s)}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Personal Instruction", "Персональная инструкция")}</label>
              <textarea
                value={editAsgForm.personalInstruction}
                onChange={(e) =>
                  setEditAsgForm((p) => ({
                    ...p,
                    personalInstruction: e.target.value,
                  }))
                }
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setEditAssignmentTarget(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton}>
                {tr("Save Changes", "Сохранить изменения")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL: View Submission & Curator Review */}
      {submissionTarget && (
        <Modal
          title={tr(`Submission Review — ${submissionTarget.title}`, `Проверка работы — ${submissionTarget.title}`)}
          subtitle={`${tr("Student", "Студент")}: ${
            students.find(
              (s) =>
                s.id ===
                (submissionTarget.studentId ||
                  submissionTarget.assignedStudentIds?.[0]),
            )?.name || tr("Student", "Студент")
          } · ${tr("Deadline", "Дедлайн")}: ${submissionTarget.deadline}`}
          onClose={() => setSubmissionTarget(null)}
          maxWidth={640}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(submissionTarget.submissions || []).length === 0 ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: "#f8fafd",
                  border: "1px solid #e8edf5",
                  fontSize: 13,
                  color: "#64748b",
                }}
              >
                {tr("No student submission uploaded yet.", "Студент ещё не загрузил решение.")}
              </div>
            ) : (
              <div>
                <strong style={{ display: "block", fontSize: 12.5, marginBottom: 8 }}>
                  {tr("Submission Attempts", "Попытки сдачи")} ({submissionTarget.submissions.length})
                </strong>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    maxHeight: 240,
                    overflowY: "auto",
                  }}
                >
                  {submissionTarget.submissions.map((sub) => (
                    <div
                      key={sub.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: "#f8fafd",
                        border: "1px solid #e8edf5",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 11.5,
                          color: "#64748b",
                          marginBottom: 6,
                        }}
                      >
                        <strong>{tr("Attempt", "Попытка")} #{sub.attemptNumber}</strong>
                        <span>{sub.submittedAt}</span>
                      </div>
                      <p style={{ margin: "0 0 6px", fontSize: 13, color: "#1e293b" }}>
                        {sub.text || tr("No text response.", "Без текстового ответа.")}
                      </p>
                      {sub.externalLink && (
                        <a
                          href={sub.externalLink}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            fontSize: 12,
                            color: "#1769ea",
                          }}
                        >
                          <ExternalLink size={12} /> {sub.externalLink}
                        </a>
                      )}
                      {(sub.attachments || []).length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                          {sub.attachments.map((att) => (
                            <span
                              key={att.id}
                              className={`${styles.badge} ${styles.badgeBlue}`}
                            >
                              <FileText size={11} style={{ marginRight: 4 }} />
                              {att.name} ({att.size})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(submissionTarget.reviews || []).length > 0 && (
              <div>
                <strong style={{ display: "block", fontSize: 12.5, marginBottom: 6 }}>
                  {tr("Review History", "История проверок")}
                </strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {submissionTarget.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      style={{
                        padding: "8px 12px",
                        borderRadius: 8,
                        border: "1px solid #e8edf5",
                        fontSize: 12,
                      }}
                    >
                      <strong>
                        {rev.reviewerName} · {translateStatus(rev.decision)}
                      </strong>{" "}
                      <span style={{ color: "#94a3b8" }}>({rev.reviewedAt})</span>
                      <div style={{ color: "#475569", marginTop: 2 }}>
                        {rev.feedback}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.formField} style={{ marginBottom: 0 }}>
              <label>{tr("Review Feedback", "Комментарий проверки")}</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder={tr("Write feedback for the student...", "Напишите отзыв для студента...")}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setSubmissionTarget(null)}
              >
                {tr("Close", "Закрыть")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#dc5252" }}
                onClick={() => {
                  reviewAssignment(submissionTarget.id, {
                    decision: "Revision Required",
                    feedback: reviewFeedback,
                  });
                  setSubmissionTarget(null);
                }}
              >
                {tr("Request Revision", "На доработку")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                style={{ background: "#199565" }}
                onClick={() => {
                  reviewAssignment(submissionTarget.id, {
                    decision: "Approved",
                    feedback: reviewFeedback || "Approved.",
                  });
                  setSubmissionTarget(null);
                }}
              >
                {tr("Approve", "Одобрить")}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Archive Confirmation */}
      {archiveConfirm && (
        <ConfirmDialog
          title={
            archiveConfirm.item.archived
              ? archiveConfirm.kind === "template"
                ? tr("Restore Template?", "Восстановить шаблон?")
                : tr("Restore Assignment?", "Восстановить задание?")
              : archiveConfirm.kind === "template"
                ? tr("Archive Template?", "Архивировать шаблон?")
                : tr("Archive Assignment?", "Архивировать задание?")
          }
          message={tr(
            `Confirm action for "${archiveConfirm.item.title}".`,
            `Подтвердите действие для «${archiveConfirm.item.title}».`,
          )}
          confirmLabel={archiveConfirm.item.archived ? tr("Restore", "Восстановить") : tr("Archive", "Архивировать")}
          danger={!archiveConfirm.item.archived}
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={() => {
            if (archiveConfirm.kind === "template") {
              archiveAssignmentTemplate(
                archiveConfirm.item.id,
                !archiveConfirm.item.archived,
              );
            } else {
              archiveAssignment(
                archiveConfirm.item.id,
                !archiveConfirm.item.archived,
              );
            }
            setArchiveConfirm(null);
          }}
        />
      )}
    </div>
  );
}
