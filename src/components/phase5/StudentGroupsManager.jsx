"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Layers, Plus, Tag, UserMinus, UserPlus, Users } from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { studentsApi } from "../../lib/services/studentsApi";

const DEFAULT_CATEGORIES = ["Honors", "General", "Summer Programs"];

function categoryBadgeClass(cat = "") {
  const lower = cat.toLowerCase();
  if (lower.includes("honor")) return styles.categoryPillHonors;
  if (lower.includes("summer")) return styles.categoryPillSummer;
  return styles.categoryPillGeneral;
}

/**
 * Redesigned Student Groups Manager with categories (Honors, General, Summer Programs,
 * plus custom categories), category filtering, and clean member management.
 */
export default function StudentGroupsManager({
  open,
  onClose,
  students = [],
  onChanged,
}) {
  const { tr } = useLanguage();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("General");
  const [customCategory, setCustomCategory] = useState("");
  const [description, setDescription] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [studentToAdd, setStudentToAdd] = useState("");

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

  const visibleGroups = useMemo(
    () =>
      categoryFilter === "ALL"
        ? groups
        : groups.filter(
            (g) => (g.category || "General").toLowerCase() === categoryFilter.toLowerCase(),
          ),
    [groups, categoryFilter],
  );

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
        description,
      });
      setName("");
      setDescription("");
      setCustomCategory("");
      setCategory(resolvedCategory);
      loadGroups();
      setSelectedGroup(created);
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
      title={tr("Student Groups & Categories", "Группы студентов и категории")}
      subtitle={tr(
        "Organize students into Honors, General, Summer Programs, or custom cohorts for fast filtering and assignment distribution.",
        "Объединяйте студентов в категории Honors, General, Summer Programs или свои группы для фильтрации и выдачи заданий.",
      )}
      maxWidth={840}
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

      {/* Create Group Card */}
      <form
        onSubmit={handleCreate}
        style={{
          padding: 14,
          borderRadius: 14,
          background: "var(--wise-surface-alt)",
          border: "1px solid var(--wise-border)",
          marginBottom: 16,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          <div className={styles.formGroup} style={{ margin: 0 }}>
            <label>{tr("Group Name *", "Название группы *")}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr("e.g., Fall 2027 Honors STEM", "Напр., Fall 2027 Honors")}
              required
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
            <label>{tr("Description (optional)", "Описание (опционально)")}</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr("Cohort focus", "Фокус группы")}
            />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {category === "__CUSTOM__" ? (
            <div className={styles.formGroup} style={{ margin: 0, flex: 1, maxWidth: 280 }}>
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder={tr("Enter new category name...", "Введите название категории...")}
                required
              />
            </div>
          ) : (
            <span style={{ fontSize: 12, color: "var(--wise-muted)", display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Tag size={13} />
              {tr("Filter students by category on the Students page.", "По категориям можно фильтровать студентов в каталоге.")}
            </span>
          )}
          <button type="submit" className={styles.primaryButton} disabled={busy || !name.trim()}>
            <Plus size={15} />
            {tr("Create Group", "Создать группу")}
          </button>
        </div>
      </form>

      {/* Category Filter Pills */}
      <div className={styles.filterGroup} style={{ marginBottom: 14 }}>
        <button
          type="button"
          className={`${styles.filterPill} ${categoryFilter === "ALL" ? styles.filterPillActive : ""}`}
          onClick={() => setCategoryFilter("ALL")}
        >
          {tr("All Categories", "Все категории")} ({groups.length})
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, minHeight: 280 }}>
        {/* Left: Groups List */}
        <div
          style={{
            border: "1px solid var(--wise-border)",
            borderRadius: 14,
            padding: 10,
            background: "var(--wise-surface-alt)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            maxHeight: 340,
            overflowY: "auto",
          }}
        >
          {loading ? (
            <div style={{ padding: 14, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Loading groups...", "Загрузка групп...")}
            </div>
          ) : visibleGroups.length === 0 ? (
            <div style={{ padding: 14, fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No groups in this category.", "В этой категории пока нет групп.")}
            </div>
          ) : (
            visibleGroups.map((g) => {
              const active = selectedGroup?.id === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGroup(g)}
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    borderRadius: 11,
                    border: active ? "1.5px solid var(--wise-accent)" : "1px solid var(--wise-border)",
                    background: active ? "var(--wise-info-bg)" : "var(--wise-surface)",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 13.5, color: "var(--wise-navy)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Layers size={13} color={active ? "var(--wise-accent-text)" : "var(--wise-muted)"} />
                      {g.name}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
                    <span
                      className={`${styles.badge} ${categoryBadgeClass(g.category)}`}
                      style={{ fontSize: 10.5, padding: "2px 7px" }}
                    >
                      {g.category || "General"}
                    </span>
                    <span style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 600 }}>
                      {g.memberCount} {tr("students", "студ.")}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Selected Group Members */}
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
              <p>{tr("Select a group on the left to manage its members.", "Выберите группу слева для управления участниками.")}</p>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h4 style={{ margin: 0, fontSize: 16, color: "var(--wise-navy)" }}>{selectedGroup.name}</h4>
                    <span className={`${styles.badge} ${categoryBadgeClass(selectedGroup.category)}`}>
                      {selectedGroup.category || "General"}
                    </span>
                  </div>
                  {selectedGroup.description && (
                    <p style={{ margin: "5px 0 0", fontSize: 12.5, color: "var(--wise-muted)" }}>
                      {selectedGroup.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                  onClick={() => handleArchiveGroup(selectedGroup.id)}
                  disabled={busy}
                >
                  <Archive size={13} />
                  {tr("Archive", "В архив")}
                </button>
              </div>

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
