"use client";

import { useEffect, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { ConfirmDialog, Modal } from "../../../../app/admin/components/AdminUI";
import { GOAL_STAGE_OPTIONS, PRIORITY_OPTIONS } from "../../../../lib/apiMappers";
import { assignmentsApi } from "../../../../lib/services/assignmentsApi";
import AssignmentTemplateGrid from "../../AssignmentTemplateGrid";
import CategoryQuickCreateRow from "../../CategoryQuickCreateRow";
import styles from "../AdminAssignmentsWorkspace.module.css";

/**
 * Secondary Admin modals preserving existing Shared Assignment Bank,
 * Categories management, and Distribution History without adding extra top-level tabs.
 */
export default function AdminBankAndHistoryModals({
  activeModal, // null | "bank" | "categories" | "history"
  categories,
  onClose,
  onUseTemplate,
  onCategoriesChanged,
  onFeedback,
  tr,
  translateStatus,
}) {
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [inlineCategoryName, setInlineCategoryName] = useState("");

  // Bank / templates state
  const [templates, setTemplates] = useState([]);
  const [templateSearch, setTemplateSearch] = useState("");
  const [tplCategoryFilter, setTplCategoryFilter] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [tplTick, setTplTick] = useState(0);
  const [templateEditor, setTemplateEditor] = useState(null); // { editing: null | tpl }
  const [templateForm, setTemplateForm] = useState({
    title: "",
    description: "",
    categoryId: "",
    subcategory: "",
    assignmentType: "CORE",
    programStage: "",
    priority: "MEDIUM",
    defaultDays: 7,
  });
  const [confirmTplAction, setConfirmTplAction] = useState(null);

  // Distribution history state
  const [distributions, setDistributions] = useState([]);
  const [distLoading, setDistLoading] = useState(false);

  useEffect(() => {
    if (activeModal !== "bank") return;
    let active = true;
    const controller = new AbortController();
    async function loadTemplates() {
      setTemplatesLoading(true);
      try {
        const res = await assignmentsApi.listTemplates(
          {
            page: 1,
            limit: 50,
            categoryId: tplCategoryFilter || undefined,
            search: templateSearch.trim() || undefined,
          },
          { signal: controller.signal },
        );
        if (active && !controller.signal.aborted) {
          setTemplates(res.data || []);
        }
      } catch {
        // non-fatal
      } finally {
        if (active && !controller.signal.aborted) setTemplatesLoading(false);
      }
    }
    void loadTemplates();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeModal, tplCategoryFilter, templateSearch, tplTick]);

  useEffect(() => {
    if (activeModal !== "history") return;
    let active = true;
    const controller = new AbortController();
    async function loadHistory() {
      setDistLoading(true);
      try {
        const res = await assignmentsApi.listDistributions(
          { page: 1, limit: 30 },
          { signal: controller.signal },
        );
        if (active && !controller.signal.aborted) {
          setDistributions(res.data || []);
        }
      } catch {
        // non-fatal
      } finally {
        if (active && !controller.signal.aborted) setDistLoading(false);
      }
    }
    void loadHistory();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeModal]);

  async function handleCreateCategory(e) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.createCategory({ name: newCategoryName.trim() });
      setNewCategoryName("");
      onFeedback?.({ type: "success", text: tr("Category created.", "Категория создана.") });
      onCategoriesChanged?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCategory(catId) {
    setBusy(true);
    setModalError("");
    try {
      await assignmentsApi.archiveCategory(catId);
      onFeedback?.({ type: "success", text: tr("Category removed.", "Категория удалена.") });
      onCategoriesChanged?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  function openTemplateEditor(tpl = null) {
    setModalError("");
    setTemplateForm({
      title: tpl?.title || "",
      description: tpl?.description || "",
      categoryId: tpl?.categoryId || categories[0]?.id || "",
      subcategory: tpl?.subcategory || "",
      assignmentType: tpl?.assignmentType || "CORE",
      programStage: tpl?.programStage || "",
      priority: tpl?.priority || "MEDIUM",
      defaultDays: tpl?.defaultDays ?? 7,
    });
    setTemplateEditor({ editing: tpl });
  }

  async function handleSaveTemplate(e) {
    e.preventDefault();
    setBusy(true);
    setModalError("");
    try {
      if (templateEditor?.editing?.id) {
        await assignmentsApi.updateTemplate(templateEditor.editing.id, templateForm);
        onFeedback?.({ type: "success", text: tr("Template updated.", "Шаблон обновлён.") });
      } else {
        await assignmentsApi.createTemplate(templateForm);
        onFeedback?.({ type: "success", text: tr("Template created.", "Шаблон создан.") });
      }
      setTemplateEditor(null);
      setTplTick((n) => n + 1);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateTemplate(tpl) {
    setBusy(true);
    try {
      await assignmentsApi.duplicateTemplate(tpl.id);
      onFeedback?.({ type: "success", text: tr("Template duplicated.", "Шаблон скопирован.") });
      setTplTick((n) => n + 1);
    } catch (err) {
      onFeedback?.({ type: "error", text: err instanceof Error ? err.message : "Failed." });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmTplAction() {
    if (!confirmTplAction) return;
    setBusy(true);
    try {
      if (confirmTplAction.kind === "delete") {
        await assignmentsApi.deleteTemplate(confirmTplAction.item.id);
        onFeedback?.({ type: "success", text: tr("Template deleted.", "Шаблон удалён.") });
      } else if (confirmTplAction.restore) {
        await assignmentsApi.restoreTemplate(confirmTplAction.item.id);
        onFeedback?.({ type: "success", text: tr("Template restored.", "Шаблон восстановлен.") });
      } else {
        await assignmentsApi.archiveTemplate(confirmTplAction.item.id);
        onFeedback?.({ type: "success", text: tr("Template archived.", "Шаблон архивирован.") });
      }
      setConfirmTplAction(null);
      setTplTick((n) => n + 1);
    } catch (err) {
      onFeedback?.({ type: "error", text: err instanceof Error ? err.message : "Failed." });
      setConfirmTplAction(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickCreateCategory() {
    if (!inlineCategoryName.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      const created = await assignmentsApi.createCategory({
        name: inlineCategoryName.trim(),
      });
      setInlineCategoryName("");
      if (created?.id) {
        setTemplateForm((prev) => ({ ...prev, categoryId: created.id }));
      }
      onFeedback?.({ type: "success", text: tr("Category created.", "Категория создана.") });
      onCategoriesChanged?.();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  function handleCloseAll() {
    setModalError("");
    setNewCategoryName("");
    setInlineCategoryName("");
    setTemplateEditor(null);
    setConfirmTplAction(null);
    onClose?.();
  }

  if (!activeModal) return null;

  return (
    <>
      {activeModal === "categories" && (
        <Modal
          title={tr("Assignment Categories", "Категории заданий")}
          subtitle={tr("Organize student assignment templates and homework.", "Управляйте категориями заданий для студентов.")}
          onClose={handleCloseAll}
          maxWidth={480}
        >
          <div className={styles.modalForm}>
            {modalError && (
              <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateCategory} style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                required
                maxLength={100}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder={tr("New category name...", "Название новой категории...")}
                style={{ flex: 1 }}
              />
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                <Plus size={14} aria-hidden="true" />
                <span>{tr("Add", "Добавить")}</span>
              </button>
            </form>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 280, overflowY: "auto" }}>
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: "1px solid var(--wise-border)",
                  }}
                >
                  <span style={{ fontSize: "0.86rem", fontWeight: 500 }}>{cat.name}</span>
                  <button
                    type="button"
                    className={styles.clearBtn}
                    disabled={busy}
                    onClick={() => void handleDeleteCategory(cat.id)}
                    title={tr("Delete category", "Удалить категорию")}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {activeModal === "bank" && (
        <Modal
          title={tr("Shared Assignment Bank", "Общий банк заданий")}
          subtitle={tr("Reusable templates for assigning student homework.", "Шаблоны для назначения заданий студентам.")}
          onClose={onClose}
          maxWidth={880}
        >
          <div className={styles.modalForm}>
            <div className={styles.toolbarRow}>
              <div className={styles.searchWrap}>
                <Search size={14} className={styles.searchIcon} aria-hidden="true" />
                <input
                  type="search"
                  className={styles.searchInput}
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder={tr("Search templates...", "Поиск шаблонов...")}
                />
              </div>
              <select
                className={styles.selectInput}
                value={tplCategoryFilter}
                onChange={(e) => setTplCategoryFilter(e.target.value)}
              >
                <option value="">{tr("All Categories", "Все категории")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => openTemplateEditor(null)}
              >
                <Plus size={14} aria-hidden="true" />
                <span>{tr("New Template", "Новый шаблон")}</span>
              </button>
            </div>

            {templatesLoading && templates.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyBody}>{tr("Loading templates...", "Загрузка шаблонов...")}</p>
              </div>
            ) : templates.length === 0 ? (
              <div className={styles.emptyState}>
                <p className={styles.emptyTitle}>{tr("No templates found", "Шаблоны не найдены")}</p>
              </div>
            ) : (
              <AssignmentTemplateGrid
                templates={templates}
                mode="admin"
                onUseTemplate={(tpl) => {
                  onClose();
                  onUseTemplate?.(tpl);
                }}
                onDuplicate={handleDuplicateTemplate}
                onEdit={openTemplateEditor}
                onToggleArchive={(tpl) =>
                  setConfirmTplAction({ kind: "archive", item: tpl, restore: tpl.isArchived })
                }
                onDelete={(tpl) =>
                  setConfirmTplAction({ kind: "delete", item: tpl, restore: false })
                }
                tr={tr}
              />
            )}
          </div>
        </Modal>
      )}

      {activeModal === "history" && (
        <Modal
          title={tr("Distribution History", "История назначений")}
          subtitle={tr("Recent student assignment distribution batches.", "Недавние пакетные назначения заданий студентам.")}
          onClose={onClose}
          maxWidth={760}
        >
          {distLoading && distributions.length === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyBody}>{tr("Loading distribution history...", "Загрузка истории...")}</p>
            </div>
          ) : distributions.length === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyTitle}>{tr("No distribution batches yet", "История назначений пока пуста")}</p>
            </div>
          ) : (
            <div className={styles.desktopList} style={{ display: "block" }}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Template", "Шаблон")}</th>
                    <th>{tr("Assigned To", "Кому")}</th>
                    <th>{tr("Assigned By", "Кто")}</th>
                    <th>{tr("Date", "Дата")}</th>
                  </tr>
                </thead>
                <tbody>
                  {distributions.map((b) => (
                    <tr key={b.id}>
                      <td><strong>{b.templateTitle}</strong></td>
                      <td>{b.targetLabel} ({b.assignedCount})</td>
                      <td>{b.assignedByName || "—"}</td>
                      <td>{b.assignedDate || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      {templateEditor && (
        <Modal
          title={
            templateEditor.editing
              ? tr("Edit Template", "Редактировать шаблон")
              : tr("New Assignment Template", "Новый шаблон задания")
          }
          onClose={() => setTemplateEditor(null)}
          maxWidth={560}
        >
          <form className={styles.modalForm} onSubmit={handleSaveTemplate}>
            {modalError && (
              <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
                <span>{modalError}</span>
              </div>
            )}
            <div className={styles.field}>
              <label>{tr("Title", "Название")} *</label>
              <input
                type="text"
                required
                value={templateForm.title}
                onChange={(e) => setTemplateForm({ ...templateForm, title: e.target.value })}
              />
            </div>
            <div className={styles.field}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={4}
                value={templateForm.description}
                onChange={(e) => setTemplateForm({ ...templateForm, description: e.target.value })}
              />
            </div>
            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label>{tr("Category", "Категория")}</label>
                <select
                  value={templateForm.categoryId}
                  onChange={(e) => setTemplateForm({ ...templateForm, categoryId: e.target.value })}
                >
                  <option value="">{tr("Select category...", "Выберите...")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <label>{tr("Priority", "Приоритет")}</label>
                <select
                  value={templateForm.priority}
                  onChange={(e) => setTemplateForm({ ...templateForm, priority: e.target.value })}
                >
                  {PRIORITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {translateStatus(o.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <CategoryQuickCreateRow
              value={inlineCategoryName}
              onChange={setInlineCategoryName}
              onAdd={handleQuickCreateCategory}
              disabled={busy}
              placeholder={tr("Quick add category...", "Быстро добавить категорию...")}
              addLabel={tr("Add", "Добавить")}
            />
            <div className={styles.fieldRow}>
              <div className={styles.field}>
                <label>{tr("Stage", "Этап")}</label>
                <select
                  value={templateForm.programStage}
                  onChange={(e) => setTemplateForm({ ...templateForm, programStage: e.target.value })}
                >
                  <option value="">{tr("Any Stage", "Любой этап")}</option>
                  {GOAL_STAGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.field}>
                <label>{tr("Default Days", "Срок (дней)")}</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={templateForm.defaultDays}
                  onChange={(e) =>
                    setTemplateForm({ ...templateForm, defaultDays: Number(e.target.value) || 7 })
                  }
                />
              </div>
            </div>
            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => setTemplateEditor(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {tr("Save Template", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmTplAction && (
        <ConfirmDialog
          title={
            confirmTplAction.kind === "delete"
              ? tr("Delete Template", "Удалить шаблон")
              : confirmTplAction.restore
                ? tr("Restore Template", "Восстановить шаблон")
                : tr("Archive Template", "Архивировать шаблон")
          }
          message={confirmTplAction.item.title}
          confirmLabel={tr("Confirm", "Подтвердить")}
          danger={confirmTplAction.kind === "delete" || !confirmTplAction.restore}
          busy={busy}
          onConfirm={handleConfirmTplAction}
          onCancel={() => setConfirmTplAction(null)}
        />
      )}
    </>
  );
}
