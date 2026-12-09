"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Pencil, Plus, RefreshCw, Tag, Trash2, X } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import { requestsApi } from "../../lib/services/requestsApi";

const COLOR_PRESETS = [
  "#0ea5e9",
  "#2563eb",
  "#7c3aed",
  "#059669",
  "#d97706",
  "#dc2626",
  "#64748b",
];

const emptyForm = {
  nameEn: "",
  nameRu: "",
  description: "",
  descriptionRu: "",
  color: "#0ea5e9",
  isActive: true,
  sortOrder: 0,
};

export default function RequestCategoriesManager({ onCategoriesChanged }) {
  const { language, tr } = useLanguage();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [modalOpen, setModalOpen] = useState(null); // null | { editing: null | category }
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const loadCategories = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    requestsApi
      .listCategories({ includeInactive: true })
      .then((list) => {
        if (!active) return;
        setCategories(list || []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Could not load categories.", "Не удалось загрузить категории."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  function openCreate() {
    setModalError("");
    setForm({ ...emptyForm, sortOrder: categories.length + 1 });
    setModalOpen({ editing: null });
  }

  function openEdit(cat) {
    setModalError("");
    setForm({
      nameEn: cat.nameEn || "",
      nameRu: cat.nameRu || "",
      description: cat.description || "",
      descriptionRu: cat.descriptionRu || "",
      color: cat.color || "#0ea5e9",
      isActive: cat.isActive !== false,
      sortOrder: Number(cat.sortOrder ?? 0),
    });
    setModalOpen({ editing: cat });
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!form.nameEn.trim() || !form.nameRu.trim()) return;
    setBusy(true);
    setModalError("");
    try {
      if (modalOpen?.editing) {
        await requestsApi.updateCategory(modalOpen.editing.id, form);
        setNotice({
          type: "success",
          text: tr("Request category updated.", "Категория запросов обновлена."),
        });
      } else {
        await requestsApi.createCategory(form);
        setNotice({
          type: "success",
          text: tr("Request category created.", "Категория запросов создана."),
        });
      }
      setModalOpen(null);
      await loadCategories();
      onCategoriesChanged?.();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Failed to save category.", "Ошибка сохранения категории."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActive(cat) {
    setBusy(true);
    try {
      await requestsApi.updateCategory(cat.id, { isActive: !cat.isActive });
      await loadCategories();
      onCategoriesChanged?.();
      setNotice({
        type: "success",
        text: cat.isActive
          ? tr("Category disabled.", "Категория отключена.")
          : tr("Category enabled.", "Категория включена."),
      });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : tr("Failed.", "Ошибка."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(cat) {
    setBusy(true);
    try {
      await requestsApi.deleteCategory(cat.id);
      await loadCategories();
      onCategoriesChanged?.();
      setNotice({
        type: "success",
        text: tr("Category deleted.", "Категория удалена."),
      });
    } catch (err) {
      setNotice({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : tr("Could not delete category.", "Не удалось удалить категорию."),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Tag size={18} />
            {tr("Student Request Categories", "Категории запросов студентов")}
          </h2>
          <p>
            {tr(
              "Create, edit, translate (EN/RU), enable/disable, or safely remove categories used in student requests.",
              "Создавайте, редактируйте (EN/RU), включайте/отключайте или удаляйте неиспользуемые категории запросов.",
            )}
          </p>
        </div>
        <div className={styles.rowActions}>
          <button
            type="button"
            className={styles.smallButton}
            onClick={() => void loadCategories()}
          >
            <RefreshCw size={13} /> {tr("Refresh", "Обновить")}
          </button>
          <button type="button" className={styles.primaryButton} onClick={openCreate}>
            <Plus size={14} /> {tr("Add Category", "Добавить категорию")}
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 12,
            padding: "10px 14px",
            borderRadius: 10,
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background:
              notice.type === "error"
                ? "var(--wise-danger-bg)"
                : "var(--wise-success-bg)",
            color:
              notice.type === "error"
                ? "var(--wise-danger-text)"
                : "var(--wise-success-text)",
            border:
              notice.type === "error"
                ? "1px solid var(--wise-danger-border)"
                : "1px solid var(--wise-success-border)",
          }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error ? (
        <div className={styles.emptyState}>
          <p>{error}</p>
        </div>
      ) : loading ? (
        <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
          {tr("Loading categories...", "Загрузка категорий...")}
        </p>
      ) : categories.length === 0 ? (
        <div className={styles.emptyState}>
          <p>{tr("No categories configured yet.", "Категории ещё не созданы.")}</p>
        </div>
      ) : (
        <div className={styles.listStack}>
          {categories.map((cat) => (
            <div key={cat.id} className={styles.listItem}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: "50%",
                      background: cat.color || "#0ea5e9",
                      display: "inline-block",
                      flexShrink: 0,
                    }}
                  />
                  <strong style={{ fontSize: 14 }}>
                    {language === "ru" ? cat.nameRu : cat.nameEn}
                  </strong>
                  <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                    ({language === "ru" ? cat.nameEn : cat.nameRu})
                  </span>
                  <span
                    className={`${styles.badge} ${
                      cat.isActive ? styles.badgeSuccess : styles.badgeGray
                    }`}
                  >
                    {cat.isActive ? tr("Enabled", "Активна") : tr("Disabled", "Отключена")}
                  </span>
                  <span className={`${styles.badge} ${styles.badgeGray}`}>
                    {cat.requestsCount} {tr("requests", "запросов")}
                  </span>
                </div>
                {(cat.description || cat.descriptionRu) && (
                  <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
                    {language === "ru" ? cat.descriptionRu || cat.description : cat.description}
                  </p>
                )}
              </div>

              <div className={styles.rowActions}>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={busy}
                  onClick={() => handleToggleActive(cat)}
                >
                  <Check size={12} />
                  {cat.isActive ? tr("Disable", "Отключить") : tr("Enable", "Включить")}
                </button>
                <button
                  type="button"
                  className={styles.iconActionBtn}
                  disabled={busy}
                  onClick={() => openEdit(cat)}
                  title={tr("Edit category", "Редактировать")}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                  disabled={busy || cat.requestsCount > 0}
                  onClick={() => handleDelete(cat)}
                  title={
                    cat.requestsCount > 0
                      ? tr(
                          "Cannot delete category referenced by requests; disable it instead.",
                          "Нельзя удалить категорию, используемую в запросах; отключите её.",
                        )
                      : tr("Delete category", "Удалить категорию")
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <Modal
          title={
            modalOpen.editing
              ? tr("Edit Request Category", "Редактировать категорию")
              : tr("Create Request Category", "Новая категория запросов")
          }
          onClose={() => setModalOpen(null)}
          maxWidth={560}
        >
          <form className={styles.formStack} onSubmit={handleSave}>
            {modalError && (
              <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>
            )}
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("English Name *", "Название (EN) *")}</label>
                <input
                  required
                  value={form.nameEn}
                  onChange={(e) => setForm((p) => ({ ...p, nameEn: e.target.value }))}
                  placeholder="e.g., University Applications"
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Russian Name *", "Название (RU) *")}</label>
                <input
                  required
                  value={form.nameRu}
                  onChange={(e) => setForm((p) => ({ ...p, nameRu: e.target.value }))}
                  placeholder="напр., Заявки в университеты"
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Description (EN)", "Описание (EN)")}</label>
              <input
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            <div className={styles.formField}>
              <label>{tr("Description (RU)", "Описание (RU)")}</label>
              <input
                value={form.descriptionRu}
                onChange={(e) => setForm((p) => ({ ...p, descriptionRu: e.target.value }))}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Badge Color", "Цвет")}</label>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  {COLOR_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, color: hex }))}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: hex,
                        border:
                          form.color === hex
                            ? "3px solid var(--wise-navy)"
                            : "2px solid transparent",
                        cursor: "pointer",
                      }}
                      title={hex}
                    />
                  ))}
                  <input
                    type="text"
                    value={form.color}
                    onChange={(e) => setForm((p) => ({ ...p, color: e.target.value }))}
                    style={{ width: 92 }}
                  />
                </div>
              </div>
              <div className={styles.formField}>
                <label>{tr("Sort Order", "Порядок")}</label>
                <input
                  type="number"
                  min={0}
                  value={form.sortOrder}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, sortOrder: Number(e.target.value || 0) }))
                  }
                />
              </div>
            </div>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
              />
              {tr("Active (available in student request creation)", "Активна (доступна студентам)")}
            </label>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setModalOpen(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Category", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
