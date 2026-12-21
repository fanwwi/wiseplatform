"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { ConfirmDialog, Modal } from "../../../../app/admin/components/AdminUI";
import GroupColorBadge from "../../../common/GroupColorBadge";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { GROUP_COLOR_OPTIONS } from "../../../../lib/groupColors";
import { learningApi } from "../../../../lib/services/learningApi";
import { studentsApi } from "../../../../lib/services/studentsApi";

const DEFAULT_CATEGORIES = ["General", "Honors", "Summer Programs", "SAT / IELTS", "Early Action"];

/**
 * Full Curriculum Group Management & Module/Video Lesson Access Assignment Panel.
 * Uses the unified StudentGroup, StudentGroupMembership, LearningModuleGroupAccess, and VideoLessonGroupAccess tables.
 */
export default function CurriculumGroupsPanel({ role = "ADMIN", onAccessChanged }) {
  const { lang, tr } = useLanguage();
  const isRu = lang === "ru";
  const isAdmin = role === "ADMIN";

  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [groupAccessData, setGroupAccessData] = useState(null);
  const [selectedModuleIds, setSelectedModuleIds] = useState(new Set());
  const [selectedLessonIds, setSelectedLessonIds] = useState(new Set());
  const [expandedModules, setExpandedModules] = useState({});

  const [groupSearch, setGroupSearch] = useState("");
  const [studentToAdd, setStudentToAdd] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Create / Edit Group modal
  const [groupModal, setGroupModal] = useState(null); // { mode: "create" | "edit", id?, name, category, color, parentGroupId, description }
  const [archiveTarget, setArchiveTarget] = useState(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const [reloadTick, setReloadTick] = useState(0);
  const loadGroupsAndStudents = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      studentsApi.listGroups(),
      studentsApi.list({ status: "ACTIVE", limit: 200 }).catch(() => ({ data: [] })),
    ])
      .then(([grpList, stuRes]) => {
        if (!active) return;
        const list = Array.isArray(grpList) ? grpList : [];
        setGroups(list);
        setStudents(stuRes?.data || []);
        setSelectedGroupId((prev) => {
          if (prev && list.some((g) => g.id === prev)) return prev;
          return list[0]?.id || null;
        });
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load curriculum groups.", "Не удалось загрузить группы."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  const [accessReloadTick, setAccessReloadTick] = useState(0);
  const loadGroupAccess = useCallback(() => {
    setLoadingAccess(true);
    setAccessReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!selectedGroupId) return;
    let active = true;
    learningApi
      .getGroupAccess(selectedGroupId)
      .then((res) => {
        if (!active) return;
        setGroupAccessData(res);
        setSelectedModuleIds(new Set(res?.moduleIds || []));
        setSelectedLessonIds(new Set(res?.lessonIds || []));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load group access rules.", "Не удалось загрузить доступы группы."),
        );
      })
      .finally(() => {
        if (active) setLoadingAccess(false);
      });
    return () => {
      active = false;
    };
  }, [selectedGroupId, accessReloadTick, tr]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId],
  );

  const mainGroups = useMemo(
    () => groups.filter((g) => !g.parentGroupId),
    [groups],
  );

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        (g.name || "").toLowerCase().includes(q) ||
        (g.category || "").toLowerCase().includes(q) ||
        (g.parentGroup?.name || "").toLowerCase().includes(q),
    );
  }, [groups, groupSearch]);

  const currentMemberIds = useMemo(
    () => new Set((selectedGroup?.members || []).map((m) => m.studentId || m.id)),
    [selectedGroup],
  );

  const availableStudentsToAdd = useMemo(
    () => students.filter((s) => !s.isArchived && !currentMemberIds.has(s.id)),
    [students, currentMemberIds],
  );

  async function handleSaveGroupModal(e) {
    e.preventDefault();
    if (!groupModal?.name?.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (groupModal.mode === "create") {
        const created = await studentsApi.createGroup({
          name: groupModal.name.trim(),
          category: groupModal.category || "General",
          color: groupModal.color || "BLUE",
          parentGroupId: groupModal.parentGroupId || undefined,
          description: groupModal.description?.trim() || undefined,
        });
        setNotice(tr(`Group "${created.name}" created.`, `Группа «${created.name}» создана.`));
        setGroupModal(null);
        await loadGroupsAndStudents();
        if (created?.id) setSelectedGroupId(created.id);
      } else {
        await studentsApi.updateGroup(groupModal.id, {
          name: groupModal.name.trim(),
          category: groupModal.category || "General",
          color: groupModal.color || "BLUE",
          description: groupModal.description?.trim() || "",
        });
        setNotice(tr("Group updated.", "Группа обновлена."));
        setGroupModal(null);
        await loadGroupsAndStudents();
      }
      onAccessChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not save group.", "Ошибка сохранения группы."));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveGroup() {
    if (!archiveTarget) return;
    setBusy(true);
    setError("");
    try {
      await studentsApi.archiveGroup(archiveTarget.id);
      setNotice(tr(`Group "${archiveTarget.name}" archived.`, `Группа «${archiveTarget.name}» архивирована.`));
      setArchiveTarget(null);
      await loadGroupsAndStudents();
      onAccessChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not archive group.", "Ошибка архивирования группы."));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddMember() {
    if (!selectedGroup || !studentToAdd) return;
    setBusy(true);
    setError("");
    try {
      await studentsApi.addGroupMembers(selectedGroup.id, [studentToAdd]);
      setStudentToAdd("");
      await loadGroupsAndStudents();
      setNotice(tr("Student added to group.", "Ученик добавлен в группу."));
      onAccessChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to add student.", "Не удалось добавить ученика."));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(studentId) {
    if (!selectedGroup) return;
    setBusy(true);
    setError("");
    try {
      await studentsApi.removeGroupMember(selectedGroup.id, studentId);
      await loadGroupsAndStudents();
      setNotice(tr("Student removed from group.", "Ученик удалён из группы."));
      onAccessChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to remove student.", "Не удалось удалить ученика."));
    } finally {
      setBusy(false);
    }
  }

  function toggleModuleAccess(moduleId) {
    setSelectedModuleIds((prev) => {
      const next = new Set(prev);
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  }

  function toggleLessonAccess(lessonId) {
    setSelectedLessonIds((prev) => {
      const next = new Set(prev);
      if (next.has(lessonId)) next.delete(lessonId);
      else next.add(lessonId);
      return next;
    });
  }

  async function handleSaveGroupAccess() {
    if (!selectedGroupId) return;
    setBusy(true);
    setError("");
    try {
      const updated = await learningApi.updateGroupAccess(selectedGroupId, {
        moduleIds: Array.from(selectedModuleIds),
        lessonIds: Array.from(selectedLessonIds),
      });
      setGroupAccessData(updated);
      setSelectedModuleIds(new Set(updated?.moduleIds || []));
      setSelectedLessonIds(new Set(updated?.lessonIds || []));
      setNotice(
        tr(
          "Group curriculum access saved and synchronized across WISE.",
          "Доступы группы сохранены и синхронизированы по всей платформе.",
        ),
      );
      onAccessChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not save group access.", "Не удалось сохранить доступы группы."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {notice && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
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
          }}
        >
          {error}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(260px, 320px) 1fr",
          gap: 16,
          alignItems: "start",
        }}
      >
        {/* Left: Groups List */}
        <section className={styles.panel} style={{ padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <strong style={{ fontSize: 14, color: "var(--wise-navy)", display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Layers size={15} /> {tr("Curriculum Groups", "Группы")} ({groups.length})
            </strong>
            <button
              type="button"
              className={styles.primaryButton}
              style={{ padding: "6px 10px", fontSize: 12 }}
              onClick={() =>
                setGroupModal({
                  mode: "create",
                  name: "",
                  category: "General",
                  color: "BLUE",
                  parentGroupId: "",
                  description: "",
                })
              }
            >
              <Plus size={13} /> {tr("New Group", "Создать")}
            </button>
          </div>

          <div className={styles.searchInputWrap} style={{ marginBottom: 10 }}>
            <Search size={13} />
            <input
              type="text"
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder={tr("Search groups...", "Поиск группы...")}
            />
          </div>

          {loading ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Loading groups...", "Загрузка групп...")}
            </p>
          ) : filteredGroups.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("No groups found. Create one to manage group curriculum access.", "Групп пока нет. Создайте группу для настройки доступов.")}
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 540, overflowY: "auto" }}>
              {filteredGroups.map((g) => {
                const active = g.id === selectedGroupId;
                const membersCount = g.memberCount ?? g.membersCount ?? (g.members || []).length;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroupId(g.id)}
                    style={{
                      textAlign: "left",
                      padding: "9px 11px",
                      borderRadius: 10,
                      border: active ? "1.5px solid var(--wise-accent)" : "1px solid var(--wise-border)",
                      background: active ? "var(--wise-info-bg)" : "var(--wise-surface)",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <GroupColorBadge
                        name={g.name}
                        color={g.color}
                        parentName={g.parentGroup?.name}
                        compact
                      />
                      <span style={{ fontSize: 11.5, color: "var(--wise-muted)", fontWeight: 600 }}>
                        {membersCount} {tr("st.", "уч.")}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                      {g.category || "General"}
                      {g.parentGroup?.name ? ` · ${tr("Subgroup", "Подгруппа")}` : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Selected Group Details, Members & Learning Access */}
        {!selectedGroup ? (
          <section className={styles.panel}>
            <div className={styles.emptyState}>
              <Users size={28} />
              <h3>{tr("Select a group", "Выберите группу")}</h3>
              <p>
                {tr(
                  "Choose a group on the left to manage its students and assign access to modules and video lessons.",
                  "Выберите группу слева, чтобы управлять составом учеников и доступами к модулям и видеоурокам.",
                )}
              </p>
            </div>
          </section>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Group Header & Members */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <GroupColorBadge
                      name={selectedGroup.name}
                      color={selectedGroup.color}
                      parentName={selectedGroup.parentGroup?.name}
                    />
                    <span className={`${styles.badge} ${styles.badgeBlue}`}>
                      {selectedGroup.category || "General"}
                    </span>
                  </div>
                  {selectedGroup.description && (
                    <p style={{ marginTop: 6 }}>{selectedGroup.description}</p>
                  )}
                </div>
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() =>
                      setGroupModal({
                        mode: "edit",
                        id: selectedGroup.id,
                        name: selectedGroup.name,
                        category: selectedGroup.category || "General",
                        color: selectedGroup.color || "BLUE",
                        parentGroupId: selectedGroup.parentGroupId || "",
                        description: selectedGroup.description || "",
                      })
                    }
                  >
                    <Pencil size={12} /> {tr("Edit", "Изменить")}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      className={styles.smallButton}
                      style={{ color: "var(--wise-danger-text)" }}
                      onClick={() => setArchiveTarget(selectedGroup)}
                    >
                      <Archive size={12} /> {tr("Archive", "В архив")}
                    </button>
                  )}
                </div>
              </div>

              {/* Add Student to Group */}
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ flex: 1, minWidth: 220, maxWidth: 380 }}>
                  <WiseSelect
                    value={studentToAdd}
                    onChange={setStudentToAdd}
                    options={[
                      { value: "", label: tr("Add student to this group...", "Добавить ученика в группу...") },
                      ...availableStudentsToAdd.map((s) => ({
                        value: s.id,
                        label: s.name,
                        sublabel: s.email,
                      })),
                    ]}
                  />
                </div>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={!studentToAdd || busy}
                  onClick={handleAddMember}
                >
                  <UserPlus size={13} /> {tr("Add Student", "Добавить ученика")}
                </button>
              </div>

              {/* Group Members List */}
              {(selectedGroup.members || []).length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
                  {tr("No students in this group yet.", "В этой группе пока нет учеников.")}
                </p>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {(selectedGroup.members || []).map((m) => {
                    const sid = m.studentId || m.id;
                    return (
                      <div
                        key={sid}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "6px 10px",
                          borderRadius: 10,
                          background: "var(--wise-surface-alt)",
                          border: "1px solid var(--wise-border)",
                          fontSize: 12.5,
                        }}
                      >
                        <strong>{m.fullName || m.name || m.email}</strong>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveMember(sid)}
                          title={tr("Remove from group", "Удалить из группы")}
                          style={{
                            background: "none",
                            border: 0,
                            cursor: "pointer",
                            color: "var(--wise-danger-text)",
                            display: "inline-flex",
                            padding: 2,
                          }}
                        >
                          <UserMinus size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Modules & Video Lessons Access Assignment */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <BookOpen size={17} />{" "}
                    {tr(
                      `Learning Materials Access — ${selectedGroup.name}`,
                      `Доступ к модулям и видеоурокам — ${selectedGroup.name}`,
                    )}
                  </h2>
                  <p>
                    {tr(
                      "Check which modules or individual video lessons should be open to students in this group. Individual student overrides still work independently.",
                      "Отметьте модули и видеоуроки, доступные ученикам этой группы. Индивидуальные доступы учеников сохраняют независимую работу.",
                    )}
                  </p>
                </div>
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => loadGroupAccess(selectedGroup.id)}
                    disabled={loadingAccess}
                  >
                    <RefreshCw size={12} />
                  </button>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={busy || loadingAccess}
                    onClick={handleSaveGroupAccess}
                  >
                    <Save size={14} />{" "}
                    {busy ? tr("Saving...", "Сохранение...") : tr("Save Group Access", "Сохранить доступы группы")}
                  </button>
                </div>
              </div>

              {loadingAccess ? (
                <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
                  {tr("Loading modules and lessons...", "Загрузка модулей и уроков...")}
                </p>
              ) : (groupAccessData?.modules || []).length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--wise-muted)" }}>
                  {tr("No active learning modules yet.", "Активных модулей пока нет.")}
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {(groupAccessData?.modules || []).map((mod) => {
                    const checked = selectedModuleIds.has(mod.id);
                    const isAll = mod.accessMode === "ALL_STUDENTS";
                    const isExpanded = Boolean(expandedModules[mod.id]);
                    const lessons = (mod.stages || []).flatMap((st) =>
                      (st.lessons || []).map((l) => ({ ...l, stageTitle: st.title })),
                    );

                    return (
                      <div
                        key={mod.id}
                        style={{
                          borderRadius: 10,
                          border: "1px solid var(--wise-border)",
                          background: "var(--wise-surface)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            padding: "10px 12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "wrap",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              onClick={() =>
                                setExpandedModules((p) => ({ ...p, [mod.id]: !p[mod.id] }))
                              }
                            >
                              {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            </button>
                            <label
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                cursor: "pointer",
                                fontSize: 13.5,
                                fontWeight: 650,
                                color: "var(--wise-navy)",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked || isAll}
                                disabled={isAll}
                                onChange={() => toggleModuleAccess(mod.id)}
                              />
                              <span>{mod.title}</span>
                            </label>
                            {isAll && (
                              <span className={`${styles.badge} ${styles.badgeSuccess}`} style={{ fontSize: 10.5 }}>
                                {tr("Open to all students", "Открыт всем")}
                              </span>
                            )}
                            {mod.inheritedFromParentGroup && !checked && !isAll && (
                              <span className={`${styles.badge} ${styles.badgeBlue}`} style={{ fontSize: 10.5 }}>
                                {tr("Inherited from main group", "От основной группы")}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                            {lessons.length} {tr("lesson(s)", "урок.")}
                          </span>
                        </div>

                        {isExpanded && lessons.length > 0 && (
                          <div
                            style={{
                              borderTop: "1px solid var(--wise-border)",
                              padding: "8px 12px 10px 36px",
                              background: "var(--wise-surface-alt)",
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                            }}
                          >
                            {lessons.map((lesson) => {
                              const lessonChecked = selectedLessonIds.has(lesson.id);
                              const coveredByMod = checked || isAll || mod.inheritedFromParentGroup;
                              return (
                                <label
                                  key={lesson.id}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    padding: "6px 8px",
                                    borderRadius: 8,
                                    background: "var(--wise-surface)",
                                    border: "1px solid var(--wise-border)",
                                    cursor: "pointer",
                                    fontSize: 12.5,
                                  }}
                                >
                                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                    <input
                                      type="checkbox"
                                      checked={lessonChecked}
                                      onChange={() => toggleLessonAccess(lesson.id)}
                                    />
                                    <PlayCircle size={13} color="var(--wise-info-dot)" />
                                    <span>{lesson.title}</span>
                                    <span style={{ fontSize: 11, color: "var(--wise-muted)" }}>
                                      ({lesson.stageTitle})
                                    </span>
                                  </span>
                                  {coveredByMod && !lessonChecked && (
                                    <span style={{ fontSize: 11, color: "var(--wise-success-text)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                                      <Check size={11} /> {tr("Included via module", "Открыт через модуль")}
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Create / Edit Group Modal */}
      {groupModal && (
        <Modal
          title={
            groupModal.mode === "create"
              ? tr("Create Curriculum Group", "Создать группу")
              : tr("Edit Group", "Редактировать группу")
          }
          onClose={() => setGroupModal(null)}
          maxWidth={520}
        >
          <form className={styles.formStack} onSubmit={handleSaveGroupModal}>
            <div className={styles.formField}>
              <label>{tr("Group Name *", "Название группы *")}</label>
              <input
                required
                value={groupModal.name}
                onChange={(e) => setGroupModal((p) => ({ ...p, name: e.target.value }))}
                placeholder={tr("e.g., Curriculum Group 1", "Напр., Curriculum Group 1")}
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Category", "Категория")}</label>
                <WiseSelect
                  value={groupModal.category}
                  onChange={(val) => setGroupModal((p) => ({ ...p, category: val }))}
                  options={DEFAULT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>
              {groupModal.mode === "create" && (
                <div className={styles.formField}>
                  <label>{tr("Parent Group (optional)", "Основная группа (опционально)")}</label>
                  <WiseSelect
                    value={groupModal.parentGroupId}
                    onChange={(val) => setGroupModal((p) => ({ ...p, parentGroupId: val }))}
                    options={[
                      { value: "", label: tr("None (Main Group)", "Нет (Основная группа)") },
                      ...mainGroups.map((g) => ({ value: g.id, label: g.name })),
                    ]}
                  />
                </div>
              )}
            </div>

            <div className={styles.formField}>
              <label>{tr("Color", "Цвет")}</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {GROUP_COLOR_OPTIONS.map((opt) => {
                  const selected = groupModal.color === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setGroupModal((p) => ({ ...p, color: opt.key }))}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 9px",
                        borderRadius: 999,
                        border: selected ? `2px solid ${opt.dot}` : `1px solid ${opt.border}`,
                        background: opt.bg,
                        color: opt.text,
                        fontSize: 12,
                        fontWeight: selected ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: opt.dot }} />
                      {isRu ? opt.ru : opt.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={styles.formField}>
              <label>{tr("Description (optional)", "Описание (опционально)")}</label>
              <textarea
                rows={2}
                value={groupModal.description}
                onChange={(e) => setGroupModal((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setGroupModal(null)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Group", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {archiveTarget && (
        <ConfirmDialog
          title={tr("Archive Group?", "Архивировать группу?")}
          message={tr(
            `Archive "${archiveTarget.name}"? Group memberships and history remain preserved in the Archive Center.`,
            `Архивировать группу «${archiveTarget.name}»? История участия сохранится в Центре архива.`,
          )}
          confirmLabel={tr("Archive", "Архивировать")}
          danger
          onCancel={() => setArchiveTarget(null)}
          onConfirm={handleArchiveGroup}
        />
      )}
    </div>
  );
}
