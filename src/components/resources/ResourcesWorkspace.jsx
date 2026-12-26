"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tag,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import { resourcesApi } from "../../lib/services/resourcesApi";
import { settingsApi } from "../../lib/services/settingsApi";
import { studentsApi } from "../../lib/services/studentsApi";
import { curatorsApi } from "../../lib/services/curatorsApi";
import { mentorsApi } from "../../lib/services/mentorsApi";

const RESOURCE_TYPES = ["GUIDE", "ARTICLE", "VIDEO", "PDF", "LINK"];

/**
 * Shared live Knowledge Base & Resources Workspace for Admin, Curator, and Student.
 */
export default function ResourcesWorkspace({ role = "ADMIN" }) {
  const { tr } = useLanguage();
  const isStudent = role === "STUDENT";
  const canManage = role === "ADMIN" || role === "CURATOR" || role === "MENTOR";

  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);

  const [categoryFilter, setCategoryFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("all");
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);

  const [readerTarget, setReaderTarget] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [form, setForm] = useState({
    title: "",
    categoryId: "",
    resourceType: "GUIDE",
    language: "en",
    visibility: "PUBLISHED",
    audienceType: role === "ADMIN" ? "ALL_STUDENTS" : "INDIVIDUAL_STUDENT",
    targetGroupId: "",
    targetStudentId: "",
    description: "",
    content: "",
    externalUrl: "",
  });

  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      resourcesApi.list({
        limit: 50,
        categoryId: categoryFilter || undefined,
        language: languageFilter !== "all" ? languageFilter : undefined,
        bookmarkedOnly: isStudent && bookmarkedOnly ? true : undefined,
        search: search || undefined,
      }),
      resourcesApi.listCategories(),
    ])
      .then(([resList, catList]) => {
        if (!active) return;
        setItems(resList.data || []);
        setCategories(catList || []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : tr("Failed to load resources.", "Не удалось загрузить ресурсы."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [categoryFilter, languageFilter, bookmarkedOnly, isStudent, search, reloadTick, tr]);

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    async function loadRefs() {
      try {
        const ref = await settingsApi.getReference();
        if (active) setGroups(ref?.groups || []);
        if (role === "ADMIN") {
          const st = await studentsApi.list({ limit: 100, status: "ACTIVE" });
          if (active) setStudents(st.data || []);
        } else if (role === "MENTOR") {
          const st = await mentorsApi.getMyStudents({ limit: 100 });
          if (active) {
            setStudents(
              (st.data || []).filter((r) => r.student).map((r) => r.student),
            );
          }
        } else {
          const st = await curatorsApi.getMyStudents({ limit: 100 });
          if (active) {
            setStudents(
              (st.data || [])
                .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
                .map((r) => r.student),
            );
          }
        }
      } catch {
        // ignore
      }
    }
    void loadRefs();
    return () => {
      active = false;
    };
  }, [canManage, role]);

  const openEditor = (item = null) => {
    setModalError("");
    setEditingItem(item);
    if (item) {
      setForm({
        title: item.title || "",
        categoryId: item.categoryId || categories[0]?.id || "",
        resourceType: item.resourceType || "GUIDE",
        language: item.language || "en",
        visibility: item.visibility || "PUBLISHED",
        audienceType: item.audienceType || "ALL_STUDENTS",
        targetGroupId: item.targetGroupId || "",
        targetStudentId: item.targetStudentId || "",
        description: item.description || "",
        content: item.content || "",
        externalUrl: item.externalUrl || "",
      });
    } else {
      setForm({
        title: "",
        categoryId: categories[0]?.id || "",
        resourceType: "GUIDE",
        language: "en",
        visibility: "PUBLISHED",
        audienceType: role === "ADMIN" ? "ALL_STUDENTS" : "INDIVIDUAL_STUDENT",
        targetGroupId: groups[0]?.id || "",
        targetStudentId: students[0]?.id || "",
        description: "",
        content: "",
        externalUrl: "",
      });
    }
    setEditorOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalError("");
    if (!form.title.trim()) {
      setModalError(tr("Resource title is required.", "Укажите название материала."));
      return;
    }
    const resolvedCategoryId = form.categoryId || categories[0]?.id || "";
    if (!resolvedCategoryId) {
      setModalError(
        tr(
          "Create or select a resource category first.",
          "Сначала создайте или выберите категорию материала.",
        ),
      );
      return;
    }
    if (form.visibility === "PUBLISHED") {
      if (form.audienceType === "GROUP" && !form.targetGroupId) {
        setModalError(
          tr("Select a target group.", "Выберите целевую группу."),
        );
        return;
      }
      if (form.audienceType === "INDIVIDUAL_STUDENT" && !form.targetStudentId) {
        setModalError(
          tr(
            "Select a target student (or save as Draft if no student is assigned yet).",
            "Выберите студента (или сохраните как Черновик).",
          ),
        );
        return;
      }
    }

    let normalizedUrl = form.externalUrl?.trim() || "";
    if (normalizedUrl && !/^https?:\/\//i.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    const payload = {
      ...form,
      categoryId: resolvedCategoryId,
      externalUrl: normalizedUrl,
    };

    setBusy(true);
    setError("");
    try {
      if (editingItem) {
        await resourcesApi.update(editingItem.id, payload);
      } else {
        await resourcesApi.create(payload);
      }
      setEditorOpen(false);
      await load();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not save resource.", "Не удалось сохранить материал."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (item) => {
    setBusy(true);
    try {
      await resourcesApi.archive(item.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBookmark = async (item) => {
    try {
      await resourcesApi.toggleBookmark(item.id);
      setReaderTarget((prev) =>
        prev && prev.id === item.id
          ? { ...prev, isBookmarked: !prev.isBookmarked }
          : prev,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to update bookmark.", "Не удалось обновить закладку."));
    }
  };

  const handleMarkComplete = async (item) => {
    try {
      await resourcesApi.updateProgress(item.id, {
        status: "COMPLETED",
        progressPercent: 100,
      });
      await load();
      setReaderTarget((prev) =>
        prev && prev.id === item.id
          ? { ...prev, lessonProgress: { status: "COMPLETED", progressPercent: 100 } }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    }
  };

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("KNOWLEDGE BASE & GUIDES", "БАЗА ЗНАНИЙ И МАТЕРИАЛЫ")}
          </div>
          <h1>{tr("Study Resources", "Учебные материалы")}</h1>
          <p>
            {isStudent
              ? tr(
                  "Guides, templates, and videos curated for your admission journey. Bookmark favorites and track completed lessons.",
                  "Гайды, шаблоны и видео для вашего поступления. Добавляйте в закладки и отмечайте изученные материалы.",
                )
              : tr(
                  "Publish admissions guides, videos, and templates targeted to all students, specific groups, or individual applicants.",
                  "Публикуйте гайды, видео и шаблоны для всех студентов, отдельных групп или индивидуально.",
                )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button type="button" className={styles.secondaryButton} onClick={load} disabled={loading}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          {canManage && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => {
                setModalError("");
                setShowCatModal(true);
              }}
            >
              <Tag size={14} /> {tr("Categories", "Категории")}
            </button>
          )}
          {canManage && (
            <button type="button" className={styles.primaryButton} onClick={() => openEditor(null)}>
              <Plus size={15} /> {tr("New Resource", "Добавить материал")}
            </button>
          )}
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            <button
              type="button"
              className={`${styles.filterPill} ${!categoryFilter ? styles.filterPillActive : ""}`}
              onClick={() => setCategoryFilter("")}
            >
              {tr("All Categories", "Все категории")}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`${styles.filterPill} ${
                  categoryFilter === cat.id ? styles.filterPillActive : ""
                }`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.name}
              </button>
            ))}

            <div style={{ width: 165 }}>
              <WiseSelect
                compact
                value={languageFilter}
                onChange={setLanguageFilter}
                options={[
                  { value: "all", label: tr("All Languages", "Все языки") },
                  { value: "en", label: "English" },
                  { value: "ru", label: "Русский" },
                ]}
              />
            </div>

            {isStudent && (
              <button
                type="button"
                className={`${styles.filterPill} ${bookmarkedOnly ? styles.filterPillActive : ""}`}
                onClick={() => setBookmarkedOnly((v) => !v)}
              >
                <Bookmark size={12} style={{ marginRight: 4 }} />
                {tr("Bookmarked", "Закладки")}
              </button>
            )}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={14} />
            <input
              type="text"
              placeholder={tr("Search resources...", "Поиск материалов...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div style={{ margin: 16, padding: "10px 14px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
            {error}
          </div>
        )}

        {loading ? (
          <div className={styles.emptyState}>
            <BookOpen size={28} />
            <h3>{tr("Loading resources...", "Загрузка материалов...")}</h3>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.emptyState}>
            <BookOpen size={28} />
            <h3>{tr("No resources found", "Материалы не найдены")}</h3>
          </div>
        ) : (
          <div
            style={{
              padding: 18,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: 14,
            }}
          >
            {items.map((item) => {
              const completed = item.lessonProgress?.status === "COMPLETED";
              return (
                <div
                  key={item.id}
                  style={{
                    border: "1px solid var(--wise-border)",
                    borderRadius: 14,
                    padding: 16,
                    background: "var(--wise-surface-alt)",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-accent-text)", textTransform: "uppercase" }}>
                        {item.category} · {item.resourceType}
                      </span>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <span style={{ fontSize: 11, color: "var(--wise-muted)", textTransform: "uppercase" }}>
                          {item.language}
                        </span>
                        {!isStudent && (
                          <StatusBadge value={item.visibility === "PUBLISHED" ? "Published" : "Draft"} />
                        )}
                        {isStudent && completed && <StatusBadge value="Completed" />}
                      </div>
                    </div>

                    <h3 style={{ margin: "8px 0 6px", fontSize: 15.5, color: "var(--wise-navy)" }}>
                      {item.title}
                    </h3>
                    {item.description && (
                      <p style={{ margin: 0, fontSize: 13, color: "var(--wise-text-secondary)", lineHeight: 1.5 }}>
                        {item.description}
                      </p>
                    )}

                    {!isStudent && (
                      <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--wise-muted)" }}>
                        {tr("Audience", "Аудитория")}:{" "}
                        <strong>
                          {item.audienceType === "GROUP"
                            ? `${tr("Group", "Группа")}: ${item.targetGroupName || "—"}`
                            : item.audienceType === "INDIVIDUAL_STUDENT"
                              ? `${tr("Student", "Студент")}: ${item.targetStudentName || "—"}`
                              : tr("All Students", "Все студенты")}
                        </strong>
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, paddingTop: 8, borderTop: "1px solid var(--wise-border)" }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => setReaderTarget(item)}
                      >
                        <BookOpen size={13} />
                        {tr("Open", "Открыть")}
                      </button>
                      {toSafeExternalUrl(item.externalUrl) && (
                        <a
                          href={toSafeExternalUrl(item.externalUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.smallButton}
                        >
                          <ExternalLink size={13} />
                          {tr("Link", "Ссылка")}
                        </a>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6 }}>
                      {isStudent && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => handleToggleBookmark(item)}
                          title={tr("Toggle bookmark", "Закладка")}
                        >
                          <Bookmark
                            size={13}
                            fill={item.isBookmarked ? "var(--wise-accent)" : "none"}
                            color={item.isBookmarked ? "var(--wise-accent)" : "var(--wise-muted)"}
                          />
                        </button>
                      )}
                      {canManage && (
                        <>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => openEditor(item)}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => handleArchive(item)}
                            disabled={busy}
                          >
                            <Archive size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Reader Modal */}
      {readerTarget && (
        <Modal
          title={readerTarget.title}
          subtitle={`${readerTarget.category} · ${readerTarget.resourceType} · ${readerTarget.createdByName}`}
          onClose={() => setReaderTarget(null)}
          maxWidth={680}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {readerTarget.description && (
              <p style={{ margin: 0, fontSize: 14, color: "var(--wise-text-secondary)", lineHeight: 1.6 }}>
                {readerTarget.description}
              </p>
            )}
            {readerTarget.content && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                  whiteSpace: "pre-wrap",
                  fontSize: 13.5,
                  lineHeight: 1.65,
                }}
              >
                {readerTarget.content}
              </div>
            )}
            {toSafeExternalUrl(readerTarget.externalUrl) && (
              <a
                href={toSafeExternalUrl(readerTarget.externalUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.primaryButton}
                style={{ alignSelf: "flex-start" }}
              >
                <ExternalLink size={14} />
                {tr("Open External Material", "Открыть внешний ресурс")}
              </a>
            )}
            {isStudent && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 10, borderTop: "1px solid var(--wise-border)" }}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  disabled={busy}
                  onClick={() => handleToggleBookmark(readerTarget)}
                >
                  <Bookmark size={14} />
                  {readerTarget.isBookmarked
                    ? tr("Remove Bookmark", "Убрать из закладок")
                    : tr("Save Bookmark", "В закладки")}
                </button>
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={busy}
                  onClick={() => handleMarkComplete(readerTarget)}
                >
                  <CheckCircle2 size={14} />
                  {readerTarget.lessonProgress?.status === "COMPLETED"
                    ? tr("Completed", "Изучено")
                    : tr("Mark as Completed", "Отметить изученным")}
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Create/Edit Resource Modal */}
      {editorOpen && (
        <Modal
          title={
            editingItem
              ? tr("Edit Study Resource", "Редактировать материал")
              : tr("Create Study Resource", "Новый учебный материал")
          }
          onClose={() => setEditorOpen(false)}
          maxWidth={640}
        >
          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {modalError && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                }}
              >
                {modalError}
              </div>
            )}
            <div className={styles.formGroup}>
              <label>{tr("Title *", "Название *")}</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>{tr("Category *", "Категория *")}</label>
                <WiseSelect
                  value={form.categoryId}
                  onChange={(val) => setForm((f) => ({ ...f, categoryId: val }))}
                  options={[
                    { value: "", label: tr("Select category", "Выберите категорию") },
                    ...categories.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
                {categories.length === 0 && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    style={{ marginTop: 6, alignSelf: "flex-start" }}
                    onClick={() => setShowCatModal(true)}
                  >
                    <Plus size={12} /> {tr("Create category first", "Создать категорию")}
                  </button>
                )}
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Type", "Тип")}</label>
                <WiseSelect
                  value={form.resourceType}
                  onChange={(val) => setForm((f) => ({ ...f, resourceType: val }))}
                  options={RESOURCE_TYPES.map((t) => ({ value: t, label: t }))}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Language", "Язык")}</label>
                <WiseSelect
                  value={form.language}
                  onChange={(val) => setForm((f) => ({ ...f, language: val }))}
                  options={[
                    { value: "en", label: "English" },
                    { value: "ru", label: "Русский" },
                    { value: "both", label: "EN + RU" },
                  ]}
                />
              </div>
              <div className={styles.formGroup}>
                <label>{tr("Visibility", "Публикация")}</label>
                <WiseSelect
                  value={form.visibility}
                  onChange={(val) => setForm((f) => ({ ...f, visibility: val }))}
                  options={[
                    { value: "PUBLISHED", label: tr("Published", "Опубликован") },
                    { value: "DRAFT", label: tr("Draft", "Черновик") },
                  ]}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formGroup}>
                <label>{tr("Target Audience", "Аудитория")}</label>
                <WiseSelect
                  value={form.audienceType}
                  onChange={(val) => setForm((f) => ({ ...f, audienceType: val }))}
                  options={[
                    ...(role === "ADMIN"
                      ? [{ value: "ALL_STUDENTS", label: tr("All Students", "Все студенты") }]
                      : []),
                    { value: "GROUP", label: tr("Specific Group", "Определённая группа") },
                    { value: "INDIVIDUAL_STUDENT", label: tr("Individual Student", "Конкретный студент") },
                  ]}
                />
              </div>

              {form.audienceType === "GROUP" && (
                <div className={styles.formGroup}>
                  <label>{tr("Target Group *", "Группа *")}</label>
                  <WiseSelect
                    value={form.targetGroupId}
                    onChange={(val) => setForm((f) => ({ ...f, targetGroupId: val }))}
                    options={[
                      { value: "", label: tr("Select group", "Выберите группу") },
                      ...groups.map((g) => ({ value: g.id, label: g.name })),
                    ]}
                  />
                </div>
              )}

              {form.audienceType === "INDIVIDUAL_STUDENT" && (
                <div className={styles.formGroup}>
                  <label>{tr("Target Student *", "Студент *")}</label>
                  <WiseSelect
                    value={form.targetStudentId}
                    onChange={(val) => setForm((f) => ({ ...f, targetStudentId: val }))}
                    options={[
                      { value: "", label: tr("Select student", "Выберите студента") },
                      ...students.map((s) => ({ value: s.id, label: s.name })),
                    ]}
                  />
                </div>
              )}
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Short Summary", "Краткое описание")}</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Guide Content (optional)", "Текст материала (опционально)")}</label>
              <textarea
                rows={4}
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("External URL (optional)", "Внешняя ссылка (опционально)")}</label>
              <input
                type="text"
                value={form.externalUrl}
                onChange={(e) => setForm((f) => ({ ...f, externalUrl: e.target.value }))}
                placeholder="https://..."
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditorOpen(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Resource", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {/* Manage Resource Categories Modal (Admin) */}
      {showCatModal && (
        <Modal
          title={tr("Manage Resource Categories", "Категории учебных материалов")}
          subtitle={tr(
            "Add or archive categories used to organize the Knowledge Base.",
            "Добавляйте и управляйте категориями для базы знаний.",
          )}
          onClose={() => {
            setModalError("");
            setShowCatModal(false);
          }}
          maxWidth={480}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {modalError && (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "var(--wise-danger-bg)",
                  border: "1px solid var(--wise-danger-border)",
                  color: "var(--wise-danger-text)",
                  fontSize: 13,
                }}
              >
                {modalError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCategoryName.trim()) return;
                setBusy(true);
                setModalError("");
                try {
                  const createdCat = await resourcesApi.createCategory(newCategoryName.trim());
                  setNewCategoryName("");
                  if (createdCat?.id) {
                    setCategories((prev) => [...prev, createdCat]);
                    setForm((prev) => ({
                      ...prev,
                      categoryId: prev.categoryId || createdCat.id,
                    }));
                  }
                  load();
                } catch (err) {
                  setModalError(err instanceof Error ? err.message : tr("Failed to add category.", "Не удалось добавить категорию."));
                } finally {
                  setBusy(false);
                }
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <div className={styles.formGroup} style={{ flex: 1, margin: 0 }}>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder={tr("e.g., Interview Prep", "Напр., Подготовка к интервью")}
                />
              </div>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={busy || !newCategoryName.trim()}
              >
                <Plus size={14} /> {tr("Add", "Добавить")}
              </button>
            </form>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" }}>
              {categories.map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "9px 12px",
                    borderRadius: 10,
                    background: "var(--wise-surface-alt)",
                    border: "1px solid var(--wise-border)",
                    fontSize: 13.5,
                  }}
                >
                  <strong style={{ color: "var(--wise-navy)" }}>{c.name}</strong>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setModalError("");
                      try {
                        await resourcesApi.archiveCategory(c.id);
                        load();
                      } catch (err) {
                        setModalError(
                          err instanceof Error
                            ? err.message
                            : tr("Failed to archive category.", "Не удалось архивировать категорию."),
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    title={tr("Archive category", "Архивировать категорию")}
                  >
                    <Archive size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
