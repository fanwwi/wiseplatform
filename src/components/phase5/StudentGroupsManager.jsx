"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Check,
  FolderTree,
  Layers,
  Pencil,
  Plus,
  Tag,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import GroupColorBadge from "../common/GroupColorBadge";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { GROUP_COLOR_OPTIONS } from "../../lib/groupColors";
import { studentsApi } from "../../lib/services/studentsApi";

const DEFAULT_CATEGORIES = ["Honors", "General", "Summer Programs"];

function categoryBadgeClass(cat = "") {
  const lower = cat.toLowerCase();
  if (lower.includes("honor")) return styles.categoryPillHonors;
  if (lower.includes("summer")) return styles.categoryPillSummer;
  return styles.categoryPillGeneral;
}

/**
 * Student Groups & Colored Subgroups Manager:
 * Supports main groups, subgroups with controlled semantic colors, editing, filtering, and membership management.
 */
export default function StudentGroupsManager({
  open,
  onClose,
  students = [],
  onChanged,
}) {
  const { tr, locale } = useLanguage();
  const isRu = locale === "ru";
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  // Filters
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");

  // Create form
  const [name, setName] = useState("");
  const [parentGroupId, setParentGroupId] = useState("");
  const [color, setColor] = useState("BLUE");
  const [category, setCategory] = useState("General");
  const [customCategory, setCustomCategory] = useState("");
  const [description, setDescription] = useState("");

  // Edit & detail selection
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [studentToAdd, setStudentToAdd] = useState("");
  const [editingMeta, setEditingMeta] = useState(false);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("BLUE");
  const [editDescription, setEditDescription] = useState("");

  const loadGroups = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    studentsApi
      .listGroups()
      .then((list) => {
        if (!active) return;
        setGroups(list);
        setSelectedGroup((prev) =>
          prev ? list.find((g) => g.id === prev.id) || list[0] || null : list[0] || null,
        );
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load groups.", "Не удалось загрузить группы."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, reloadTick, tr]);

  const allCategories = useMemo(() => {
    const set = new Set(DEFAULT_CATEGORIES);
    for (const g of groups) {
      if (g.category) set.add(g.category);
    }
    return Array.from(set);
  }, [groups]);

  const mainGroups = useMemo(
    () => groups.filter((g) => !g.parentGroupId),
    [groups],
  );

  // Organize hierarchically: main group followed immediately by its matching subgroups
  const orderedHierarchy = useMemo(() => {
    const matchesFilter = (g) => {
      const catOk =
        categoryFilter === "ALL" ||
        (g.category || "General").toLowerCase() === categoryFilter.toLowerCase();
      const colorOk =
        colorFilter === "ALL" ||
        String(g.color || "BLUE").toUpperCase() === colorFilter;
      return catOk && colorOk;
    };

    const result = [];
    const subByParent = new Map();
    const orphanSubs = [];

    for (const g of groups) {
      if (g.parentGroupId) {
        if (groups.some((p) => p.id === g.parentGroupId)) {
          const list = subByParent.get(g.parentGroupId) || [];
          list.push(g);
          subByParent.set(g.parentGroupId, list);
        } else {
          orphanSubs.push(g);
        }
      }
    }

    for (const main of mainGroups) {
      const subs = (subByParent.get(main.id) || []).filter(matchesFilter);
      if (matchesFilter(main) || subs.length > 0) {
        result.push(main);
        result.push(...subs);
      }
    }
    for (const sub of orphanSubs) {
      if (matchesFilter(sub)) result.push(sub);
    }
    return result;
  }, [groups, mainGroups, categoryFilter, colorFilter]);

  const selectGroupItem = (g) => {
    setSelectedGroup(g);
    setEditingMeta(false);
    setEditName(g?.name || "");
    setEditColor(g?.color || "BLUE");
    setEditDescription(g?.description || "");
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const resolvedCategory =
      category === "__CUSTOM__" ? customCategory.trim() || "General" : category;
    setBusy(true);
    setError("");
    try {
      const created = await studentsApi.createGroup({
        name,
        category: resolvedCategory,
        color,
        parentGroupId: parentGroupId || undefined,
        description,
      });
      setName("");
      setDescription("");
      setCustomCategory("");
      setCategory(resolvedCategory);
      loadGroups();
      selectGroupItem(created);
      onChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to create group.", "Не удалось создать группу."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMeta = async (e) => {
    e.preventDefault();
    if (!selectedGroup || !editName.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await studentsApi.updateGroup(selectedGroup.id, {
        name: editName.trim(),
        color: editColor,
        description: editDescription.trim(),
      });
      setEditingMeta(false);
      loadGroups();
      selectGroupItem({ ...selectedGroup, ...updated });
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to update group.", "Не удалось обновить группу."));
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async () => {
    if (!selectedGroup || !studentToAdd) return;
    setBusy(true);
    setError("");
    try {
      await studentsApi.addGroupMembers(selectedGroup.id, [studentToAdd]);
      setStudentToAdd("");
      loadGroups();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not add student.", "Не удалось добавить студента."));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (studentId) => {
    if (!selectedGroup) return;
    setBusy(true);
    setError("");
    try {
      await studentsApi.removeGroupMember(selectedGroup.id, studentId);
      loadGroups();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not remove student.", "Не удалось удалить студента."));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveGroup = async (groupId) => {
    setBusy(true);
    setError("");
    try {
      await studentsApi.archiveGroup(groupId);
      loadGroups();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not archive group.", "Не удалось архивировать группу."));
    } finally {
      setBusy(false);
    }
  };

  const availableToAdd = selectedGroup
    ? students.filter(
        (s) =>
          !s.isArchived &&
          !(selectedGroup.members || []).some((m) => m.studentId === s.id),
      )
    : [];

  if (!open) return null;

  return (
    <Modal
      onClose={onClose}
      title={tr("Groups & Colored Subgroups", "Группы и цветные подгруппы")}
      subtitle={tr(
        "Create main groups and color-coded subgroups inside them for targeted badges, filtering, and subgroup task assignment.",
        "Создавайте основные группы и цветные подгруппы для фильтрации студентов, бейджей и выдачи заданий.",
      )}
      maxWidth={900}
    >
      {error && (
        <div
          style={{
            marginBottom: 14,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* Create Group / Subgroup Card */}
      <form
        onSubmit={handleCreate}
        style={{
          padding: 14,
          borderRadius: 14,
          background: "var(--wise-surface-alt)",
          border: "1px solid var(--wise-border)",
          marginBottom: 14,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Name *", "Название *")}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr("e.g., STEM Cohort A", "Напр., STEM Подгруппа А")}
              required
            />
          </div>

          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Parent Main Group", "Основная группа (опц.)")}</label>
            <WiseSelect
              value={parentGroupId}
              onChange={(val) => {
                setParentGroupId(val);
                const parent = mainGroups.find((g) => g.id === val);
                if (parent?.category) setCategory(parent.category);
              }}
              options={[
                { value: "", label: tr("None (Top-level Main Group)", "Нет (Основная группа)") },
                ...mainGroups.map((g) => ({ value: g.id, label: `↳ ${g.name}` })),
              ]}
            />
          </div>

          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Category", "Категория")}</label>
            <WiseSelect
              value={category}
              onChange={setCategory}
              options={[
                ...allCategories.map((c) => ({ value: c, label: c })),
                { value: "__CUSTOM__", label: tr("+ Custom Category...", "+ Своя категория...") },
              ]}
            />
          </div>

          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Description (optional)", "Описание")}</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr("Cohort focus", "Описание группы")}
            />
          </div>
        </div>

        {/* Controlled Color Palette Selector */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--wise-muted)", marginRight: 4 }}>
              {tr("Badge Color:", "Цвет бейджа:")}
            </span>
            {GROUP_COLOR_OPTIONS.map((c) => {
              const selected = color === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setColor(c.key)}
                  title={isRu ? c.ru : c.en}
                  aria-label={isRu ? c.ru : c.en}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    border: selected ? "2px solid var(--wise-navy)" : "1px solid var(--wise-border)",
                    background: c.dot,
                    color: "#fff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    transform: selected ? "scale(1.1)" : "none",
                  }}
                >
                  {selected && <Check size={12} strokeWidth={3} />}
                </button>
              );
            })}
          </div>

          {category === "__CUSTOM__" && (
            <div className={styles.formGroup} style={{ margin: 0, flex: 1, maxWidth: 220 }}>
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder={tr("New category name...", "Новая категория...")}
                required
              />
            </div>
          )}

          <button type="submit" className={styles.primaryButton} disabled={busy || !name.trim()}>
            <Plus size={15} />
            {parentGroupId ? tr("Create Subgroup", "Создать подгруппу") : tr("Create Main Group", "Создать группу")}
          </button>
        </div>
      </form>

      {/* Filters Row (Category + Color) */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div className={styles.filterGroup}>
          <button
            type="button"
            className={`${styles.filterPill} ${categoryFilter === "ALL" ? styles.filterPillActive : ""}`}
            onClick={() => setCategoryFilter("ALL")}
          >
            {tr("All", "Все")} ({groups.length})
          </button>
          {allCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`${styles.filterPill} ${categoryFilter === cat ? styles.filterPillActive : ""}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div style={{ minWidth: 160 }}>
          <WiseSelect
            compact
            ariaLabel={tr("Filter by color", "Фильтр по цвету")}
            value={colorFilter}
            onChange={setColorFilter}
            options={[
              { value: "ALL", label: tr("All Colors", "Все цвета") },
              ...GROUP_COLOR_OPTIONS.map((c) => ({ value: c.key, label: isRu ? c.ru : c.en })),
            ]}
          />
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, minHeight: 280 }}>
        {/* Left: Hierarchy Tree */}
        <div
          style={{
            border: "1px solid var(--wise-border)",
            borderRadius: 14,
            padding: 10,
            background: "var(--wise-surface-alt)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            maxHeight: 360,
            overflowY: "auto",
          }}
        >
          {loading ? (
            <div style={{ padding: 14, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Loading groups...", "Загрузка групп...")}
            </div>
          ) : orderedHierarchy.length === 0 ? (
            <div style={{ padding: 14, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No groups or subgroups match your filter.", "Нет групп по выбранному фильтру.")}
            </div>
          ) : (
            orderedHierarchy.map((g) => {
              const active = selectedGroup?.id === g.id;
              const isSub = Boolean(g.parentGroupId);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => selectGroupItem(g)}
                  style={{
                    textAlign: "left",
                    marginLeft: isSub ? 18 : 0,
                    padding: "9px 12px",
                    borderRadius: 11,
                    border: active ? "1.5px solid var(--wise-accent)" : "1px solid var(--wise-border)",
                    background: active ? "var(--wise-info-bg)" : "var(--wise-surface)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: "var(--wise-navy)", display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                      {isSub ? <FolderTree size={13} color="var(--wise-muted)" /> : <Layers size={13} color={active ? "var(--wise-accent-text)" : "var(--wise-muted)"} />}
                      <GroupColorBadge name={g.name} color={g.color} compact />
                    </span>
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 600, flexShrink: 0 }}>
                      {g.memberCount} {tr("stud.", "студ.")}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                    <span
                      className={`${styles.badge} ${categoryBadgeClass(g.category)}`}
                      style={{ fontSize: 10.5, padding: "2px 7px" }}
                    >
                      {isSub
                        ? `${g.parentGroup?.name || tr("Subgroup", "Подгруппа")}`
                        : g.category || "General"}
                    </span>
                    {!isSub && g.subgroupCount > 0 && (
                      <span style={{ fontSize: 11, color: "var(--wise-muted)" }}>
                        {g.subgroupCount} {tr("subgroups", "подгрупп")}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Selected Group/Subgroup Detail + Edit + Members */}
        <div
          style={{
            border: "1px solid var(--wise-border)",
            borderRadius: 14,
            padding: 16,
            background: "var(--wise-surface)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {!selectedGroup ? (
            <div className={styles.emptyState} style={{ padding: 28 }}>
              <Layers size={26} />
              <p>{tr("Select a group or subgroup on the left.", "Выберите группу или подгруппу слева.")}</p>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <GroupColorBadge
                      name={selectedGroup.name}
                      color={selectedGroup.color}
                      parentName={selectedGroup.parentGroup?.name}
                    />
                    <span className={`${styles.badge} ${categoryBadgeClass(selectedGroup.category)}`}>
                      {selectedGroup.category || "General"}
                    </span>
                    {selectedGroup.parentGroup?.name && (
                      <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                        <Tag size={11} style={{ verticalAlign: "-1px", marginRight: 3 }} />
                        {tr("Main group:", "Осн. группа:")} {selectedGroup.parentGroup.name}
                      </span>
                    )}
                  </div>
                  {selectedGroup.description && (
                    <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
                      {selectedGroup.description}
                    </p>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    style={{ minHeight: 32, padding: "0 10px", fontSize: 12 }}
                    onClick={() => {
                      setEditName(selectedGroup.name);
                      setEditColor(selectedGroup.color || "BLUE");
                      setEditDescription(selectedGroup.description || "");
                      setEditingMeta((p) => !p);
                    }}
                  >
                    <Pencil size={12} />
                    {tr("Edit", "Изменить")}
                  </button>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    style={{ minHeight: 32, padding: "0 10px", fontSize: 12 }}
                    onClick={() => handleArchiveGroup(selectedGroup.id)}
                    disabled={busy}
                  >
                    <Archive size={12} />
                    {tr("Archive", "В архив")}
                  </button>
                </div>
              </div>

              {editingMeta && (
                <form
                  onSubmit={handleSaveMeta}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--wise-surface-alt)",
                    border: "1px solid var(--wise-border)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div className={styles.formGroup} style={{ margin: 0 }}>
                    <label>{tr("Rename", "Новое название")}</label>
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} required />
                  </div>
                  <div className={styles.formGroup} style={{ margin: 0 }}>
                    <label>{tr("Description", "Описание")}</label>
                    <input value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
                  </div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                      {GROUP_COLOR_OPTIONS.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => setEditColor(c.key)}
                          title={isRu ? c.ru : c.en}
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: "50%",
                            border: editColor === c.key ? "2px solid var(--wise-navy)" : "1px solid var(--wise-border)",
                            background: c.dot,
                            color: "#fff",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                        >
                          {editColor === c.key && <Check size={10} />}
                        </button>
                      ))}
                    </div>
                    <button type="submit" className={styles.primaryButton} disabled={busy}>
                      {tr("Save", "Сохранить")}
                    </button>
                  </div>
                </form>
              )}

              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ flex: 1 }}>
                  <WiseSelect
                    value={studentToAdd}
                    onChange={setStudentToAdd}
                    placeholder={tr("Choose a student to add...", "Выберите студента для добавления...")}
                    options={availableToAdd.map((s) => ({
                      value: s.id,
                      label: s.name,
                      sublabel: s.email,
                    }))}
                  />
                </div>
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={handleAddMember}
                  disabled={busy || !studentToAdd}
                >
                  <UserPlus size={14} />
                  {tr("Add", "Добавить")}
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 210, overflowY: "auto" }}>
                {(selectedGroup.members || []).length === 0 ? (
                  <div style={{ fontSize: 13, color: "var(--wise-muted)", padding: "16px 0", textAlign: "center" }}>
                    <Users size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                    {tr("No students in this group yet.", "В этой группе пока нет студентов.")}
                  </div>
                ) : (
                  selectedGroup.members.map((m) => (
                    <div
                      key={m.studentId}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "9px 12px",
                        borderRadius: 10,
                        background: "var(--wise-surface-alt)",
                        border: "1px solid var(--wise-border)",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 650, fontSize: 13, color: "var(--wise-navy)" }}>{m.studentName}</div>
                        <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{m.studentEmail}</div>
                      </div>
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => handleRemoveMember(m.studentId)}
                        disabled={busy}
                        title={tr("Remove from group", "Убрать из группы")}
                      >
                        <UserMinus size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
