"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Unlock,
  Users,
  X,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import GroupColorBadge from "../../../common/GroupColorBadge";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import { studentsApi } from "../../../../lib/services/studentsApi";

function AccessSourceBadge({ matchedVia, grantedGroups = [], inheritedFromModule = false, tr }) {
  const groupNames = (grantedGroups || [])
    .map((g) => (g.parentGroupName ? `${g.parentGroupName} — ${g.groupName}` : g.groupName))
    .filter(Boolean);

  if (matchedVia === "INDIVIDUAL") {
    return (
      <span
        className={`${styles.badge}`}
        style={{
          background: "var(--wise-purple-bg, #f5f3ff)",
          color: "var(--wise-purple-text, #6d28d9)",
          border: "1px solid var(--wise-purple-border, #ddd6fe)",
        }}
      >
        {tr("Individual (Open)", "Индивидуально (Открыт)")}
      </span>
    );
  }
  if (matchedVia === "INDIVIDUAL_DENY") {
    return (
      <span className={`${styles.badge} ${styles.badgeDanger}`}>
        {tr("Individual (Blocked)", "Индивидуально (Закрыт)")}
      </span>
    );
  }
  if (matchedVia === "GROUP" || matchedVia === "SUBGROUP") {
    return (
      <span className={`${styles.badge} ${styles.badgeBlue}`}>
        <Users size={10} style={{ marginRight: 4 }} />
        {groupNames.length > 0
          ? tr(`Via group: ${groupNames.join(", ")}`, `Через группу: ${groupNames.join(", ")}`)
          : tr("Via group", "Через группу")}
      </span>
    );
  }
  if (matchedVia === "ALL_STUDENTS") {
    return (
      <span className={`${styles.badge} ${styles.badgeSuccess}`}>
        {inheritedFromModule
          ? tr("Module (All students)", "Модуль (Все ученики)")
          : tr("All students", "Для всех учеников")}
      </span>
    );
  }
  return (
    <span className={`${styles.badge} ${styles.badgeGray}`}>
      {tr("No access", "Нет доступа")}
    </span>
  );
}

/**
 * Synchronized Learning Access control panel embedded directly inside Student Profile (Admin & Curator).
 * Reads & writes the exact same backend tables as Curriculum and Learning Library.
 */
export default function StudentLearningAccessPanel({
  studentId,
  readOnly = false,
  onMutated,
}) {
  const { tr } = useLanguage();

  const [data, setData] = useState(null);
  const [allGroups, setAllGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL"); // ALL | OPEN | CLOSED | OVERRIDES
  const [expandedModules, setExpandedModules] = useState({});
  const [selectedAddGroupId, setSelectedAddGroupId] = useState("");

  const [reloadTick, setReloadTick] = useState(0);
  const loadData = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    Promise.all([
      learningApi.getStudentAccess(studentId),
      studentsApi.listGroups().catch(() => []),
    ])
      .then(([accessRes, groupsRes]) => {
        if (!active) return;
        setData(accessRes || null);
        setAllGroups(Array.isArray(groupsRes) ? groupsRes : []);
        setExpandedModules((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const init = {};
          (accessRes?.modules || []).slice(0, 3).forEach((m) => {
            init[m.id] = true;
          });
          return init;
        });
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load student learning access.", "Не удалось загрузить учебные доступы студента."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studentId, reloadTick, tr]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const canManage = Boolean(data?.canManage) && !readOnly;

  const currentGroupIds = useMemo(
    () => new Set((data?.groups || []).map((g) => g.id)),
    [data?.groups],
  );

  const availableGroupsToAdd = useMemo(
    () => allGroups.filter((g) => !currentGroupIds.has(g.id)),
    [allGroups, currentGroupIds],
  );

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.modules || []).filter((mod) => {
      const lessons = (mod.stages || []).flatMap((st) => st.lessons || []);
      const matchesQuery =
        !q ||
        (mod.title || "").toLowerCase().includes(q) ||
        lessons.some((l) => (l.title || "").toLowerCase().includes(q));
      if (!matchesQuery) return false;

      if (statusFilter === "OPEN") {
        return mod.hasAccess || lessons.some((l) => l.hasAccess);
      }
      if (statusFilter === "CLOSED") {
        return !mod.hasAccess || lessons.some((l) => !l.hasAccess);
      }
      if (statusFilter === "OVERRIDES") {
        return Boolean(mod.individualOverride) || lessons.some((l) => Boolean(l.individualOverride));
      }
      return true;
    });
  }, [data?.modules, search, statusFilter]);

  async function handleModuleAction(moduleId, action) {
    if (!canManage) return;
    setBusyKey(`mod:${moduleId}`);
    setError("");
    try {
      const updated = await learningApi.setStudentModuleAccess(studentId, moduleId, action);
      setData(updated);
      setNotice(
        action === "ALLOW"
          ? tr("Module access opened for student.", "Доступ к модулю открыт для ученика.")
          : action === "DENY"
            ? tr("Module access closed for student.", "Доступ к модулю закрыт для ученика.")
            : tr("Module access reset to group/default rules.", "Доступ к модулю сброшен к групповым правилам."),
      );
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to update access.", "Ошибка обновления доступа."));
    } finally {
      setBusyKey("");
    }
  }

  async function handleLessonAction(lessonId, action) {
    if (!canManage) return;
    setBusyKey(`lesson:${lessonId}`);
    setError("");
    try {
      const updated = await learningApi.setStudentLessonAccess(studentId, lessonId, action);
      setData(updated);
      setNotice(
        action === "ALLOW"
          ? tr("Video lesson access opened for student.", "Доступ к видеоуроку открыт.")
          : action === "DENY"
            ? tr("Video lesson access closed for student.", "Доступ к видеоуроку закрыт.")
            : tr("Video lesson access reset to inherit module/group rules.", "Доступ к уроку сброшен к правилам модуля/группы."),
      );
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to update lesson access.", "Ошибка обновления доступа к уроку."));
    } finally {
      setBusyKey("");
    }
  }

  async function handleAddGroup() {
    if (!canManage || !selectedAddGroupId) return;
    setBusyKey(`group-add:${selectedAddGroupId}`);
    setError("");
    try {
      await studentsApi.addGroupMembers(selectedAddGroupId, [studentId]);
      setSelectedAddGroupId("");
      await loadData();
      setNotice(tr("Student added to group. Access updated automatically.", "Ученик добавлен в группу. Доступы синхронизированы."));
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not add student to group.", "Не удалось добавить ученика в группу."));
    } finally {
      setBusyKey("");
    }
  }

  async function handleRemoveGroup(groupId) {
    if (!canManage) return;
    setBusyKey(`group-rm:${groupId}`);
    setError("");
    try {
      await studentsApi.removeGroupMember(groupId, studentId);
      await loadData();
      setNotice(tr("Student removed from group. Access updated automatically.", "Ученик удалён из группы. Доступы синхронизированы."));
      onMutated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Could not remove student from group.", "Не удалось удалить ученика из группы."));
    } finally {
      setBusyKey("");
    }
  }

  if (loading && !data) {
    return (
      <section className={styles.panel}>
        <div className={styles.emptyState}>
          <Shield size={28} />
          <h3>{tr("Loading learning access settings...", "Загрузка учебных доступов...")}</h3>
        </div>
      </section>
    );
  }

  const summary = data?.summary || {
    totalModules: 0,
    openModules: 0,
    closedModules: 0,
    openLessons: 0,
    closedLessons: 0,
    groupGrantedModules: 0,
    individualGrantedModules: 0,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {!canManage && (
        <div
          role="note"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-purple-bg)",
            border: "1px solid var(--wise-purple-border)",
            color: "var(--wise-purple-text)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Lock size={14} />
          <span>
            {tr(
              "Read-only view: Only Admin, Primary Curator, and assigned Mentor can modify learning access.",
              "Только просмотр: изменять учебные доступы могут только администратор, основной куратор и назначенный ментор.",
            )}
          </span>
        </div>
      )}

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

      {/* Summary Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 10,
        }}
      >
        {[
          {
            label: tr("Open Modules", "Открыто модулей"),
            value: `${summary.openModules} / ${summary.totalModules}`,
            tone: "var(--wise-success-text)",
          },
          {
            label: tr("Open Video Lessons", "Открыто видеоуроков"),
            value: `${summary.openLessons} / ${summary.openLessons + summary.closedLessons}`,
            tone: "var(--wise-accent-text)",
          },
          {
            label: tr("Via Groups", "Через группы"),
            value: summary.groupGrantedModules,
            tone: "var(--wise-info-text)",
          },
          {
            label: tr("Individual Grants", "Индивидуально"),
            value: summary.individualGrantedModules,
            tone: "var(--wise-purple-text)",
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--wise-surface)",
              border: "1px solid var(--wise-border)",
            }}
          >
            <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>{kpi.label}</div>
            <div style={{ fontSize: 20, fontWeight: 750, color: kpi.tone, marginTop: 4 }}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Student's Curriculum Groups */}
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={17} /> {tr("Student's Groups", "Группы ученика")}
            </h2>
            <p>
              {tr(
                "Group memberships grant automatic access to modules and video lessons assigned to those groups.",
                "Участие в группах автоматически открывает модули и видеоуроки, назначенные этим группам.",
              )}
            </p>
          </div>
          <button type="button" className={styles.smallButton} onClick={loadData}>
            <RefreshCw size={13} /> {tr("Refresh", "Обновить")}
          </button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: canManage ? 12 : 0 }}>
          {(data?.groups || []).length === 0 ? (
            <span style={{ fontSize: 13, color: "var(--wise-muted)" }}>
              {tr("Not assigned to any group yet.", "Ученик пока не состоит ни в одной группе.")}
            </span>
          ) : (
            data.groups.map((g) => (
              <span
                key={g.id}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "3px 6px 3px 4px",
                  borderRadius: 999,
                  background: "var(--wise-surface-alt)",
                  border: "1px solid var(--wise-border)",
                }}
              >
                <GroupColorBadge
                  name={g.name}
                  color={g.color}
                  parentName={g.parentGroupName}
                />
                {canManage && (
                  <button
                    type="button"
                    disabled={busyKey === `group-rm:${g.id}`}
                    onClick={() => handleRemoveGroup(g.id)}
                    title={tr("Remove from group", "Убрать из группы")}
                    style={{
                      background: "none",
                      border: 0,
                      cursor: "pointer",
                      color: "var(--wise-muted)",
                      display: "inline-flex",
                      padding: 2,
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </span>
            ))
          )}
        </div>

        {canManage && availableGroupsToAdd.length > 0 && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", maxWidth: 460 }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <WiseSelect
                value={selectedAddGroupId}
                onChange={setSelectedAddGroupId}
                options={[
                  { value: "", label: tr("Add student to group...", "Добавить в группу...") },
                  ...availableGroupsToAdd.map((g) => ({
                    value: g.id,
                    label: g.parentGroup?.name ? `${g.parentGroup.name} ↳ ${g.name}` : g.name,
                    sublabel: g.category || "General",
                  })),
                ]}
              />
            </div>
            <button
              type="button"
              className={styles.smallButton}
              disabled={!selectedAddGroupId || Boolean(busyKey)}
              onClick={handleAddGroup}
            >
              <Plus size={13} /> {tr("Add to Group", "Добавить")}
            </button>
          </div>
        )}
      </section>

      {/* Modules & Video Lessons Access Controls */}
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <BookOpen size={17} /> {tr("Modules & Video Lessons Access", "Доступ к модулям и видеоурокам")}
            </h2>
            <p>
              {tr(
                "Synchronized directly with Curriculum & Learning Library. Closing access immediately blocks direct links and API requests.",
                "Синхронизировано с Curriculum и Learning Library. Закрытие доступа сразу блокирует открытие материалов по прямой ссылке и через API.",
              )}
            </p>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            marginBottom: 14,
          }}
        >
          <div className={styles.searchInputWrap} style={{ flex: 1, minWidth: 220 }}>
            <Search size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Search modules or video lessons...", "Поиск по модулям и видеоурокам...")}
            />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { id: "ALL", en: "All", ru: "Все" },
              { id: "OPEN", en: "Open", ru: "Открытые" },
              { id: "CLOSED", en: "Closed", ru: "Закрытые" },
              { id: "OVERRIDES", en: "Individual Overrides", ru: "Индивидуальные" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`${styles.filterPill} ${statusFilter === f.id ? styles.filterPillActive : ""}`}
                onClick={() => setStatusFilter(f.id)}
              >
                {tr(f.en, f.ru)}
              </button>
            ))}
          </div>
        </div>

        {filteredModules.length === 0 ? (
          <div className={styles.emptyState}>
            <BookOpen size={26} />
            <h3>{tr("No learning modules found", "Модули не найдены")}</h3>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {filteredModules.map((mod) => {
              const isExpanded = Boolean(expandedModules[mod.id]);
              const lessons = (mod.stages || []).flatMap((st) =>
                (st.lessons || []).map((l) => ({ ...l, stageTitle: st.title })),
              );
              const openLessonsInMod = lessons.filter((l) => l.hasAccess).length;
              const modBusy = busyKey === `mod:${mod.id}`;

              return (
                <div
                  key={mod.id}
                  style={{
                    borderRadius: 12,
                    border: "1px solid var(--wise-border)",
                    background: "var(--wise-surface)",
                    overflow: "hidden",
                  }}
                >
                  {/* Module Row */}
                  <div
                    style={{
                      padding: "12px 14px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                      background: mod.hasAccess
                        ? "var(--wise-surface)"
                        : "var(--wise-surface-alt)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 220 }}>
                      <button
                        type="button"
                        className={styles.iconActionBtn}
                        onClick={() =>
                          setExpandedModules((prev) => ({
                            ...prev,
                            [mod.id]: !prev[mod.id],
                          }))
                        }
                        title={tr("Toggle video lessons", "Показать видеоуроки")}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 14, color: "var(--wise-navy)" }}>
                            {mod.title}
                          </strong>
                          <span
                            className={`${styles.badge} ${
                              mod.hasAccess ? styles.badgeSuccess : styles.badgeDanger
                            }`}
                          >
                            {mod.hasAccess ? (
                              <>
                                <CheckCircle2 size={11} style={{ marginRight: 3 }} />
                                {tr("Open", "Открыт")}
                              </>
                            ) : (
                              <>
                                <Lock size={11} style={{ marginRight: 3 }} />
                                {tr("Closed", "Закрыт")}
                              </>
                            )}
                          </span>
                          <AccessSourceBadge
                            matchedVia={mod.matchedVia}
                            grantedGroups={mod.grantedGroups}
                            tr={tr}
                          />
                        </div>
                        <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 3 }}>
                          {tr(
                            `${openLessonsInMod}/${lessons.length} video lesson(s) accessible`,
                            `Доступно видеоуроков: ${openLessonsInMod} из ${lessons.length}`,
                          )}
                        </div>
                      </div>
                    </div>

                    {canManage && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        {!mod.hasAccess ? (
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={modBusy}
                            onClick={() => handleModuleAction(mod.id, "ALLOW")}
                            style={{ color: "var(--wise-success-text)" }}
                          >
                            <Unlock size={12} /> {tr("Open Module", "Открыть модуль")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={modBusy}
                            onClick={() => handleModuleAction(mod.id, "DENY")}
                            style={{ color: "var(--wise-danger-text)" }}
                          >
                            <Lock size={12} /> {tr("Close Module", "Закрыть модуль")}
                          </button>
                        )}
                        {mod.individualOverride && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            disabled={modBusy}
                            onClick={() => handleModuleAction(mod.id, "INHERIT")}
                            title={tr("Remove individual override and inherit group/module rules", "Сбросить индивидуальную настройку")}
                          >
                            <RotateCcw size={12} /> {tr("Reset", "Сбросить")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Expanded Video Lessons */}
                  {isExpanded && (
                    <div
                      style={{
                        borderTop: "1px solid var(--wise-border)",
                        padding: "10px 14px 12px 36px",
                        background: "var(--wise-surface-alt)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      {lessons.length === 0 ? (
                        <span style={{ fontSize: 12.5, color: "var(--wise-muted)" }}>
                          {tr("No video lessons in this module yet.", "В этом модуле пока нет видеоуроков.")}
                        </span>
                      ) : (
                        lessons.map((lesson) => {
                          const lBusy = busyKey === `lesson:${lesson.id}`;
                          return (
                            <div
                              key={lesson.id}
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 10,
                                flexWrap: "wrap",
                                padding: "8px 10px",
                                borderRadius: 9,
                                background: "var(--wise-surface)",
                                border: "1px solid var(--wise-border)",
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1, minWidth: 200 }}>
                                <PlayCircle
                                  size={14}
                                  color={
                                    lesson.hasAccess
                                      ? "var(--wise-success-text)"
                                      : "var(--wise-muted)"
                                  }
                                />
                                <div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                    <span style={{ fontSize: 13, fontWeight: 600, color: "var(--wise-navy)" }}>
                                      {lesson.title}
                                    </span>
                                    <span
                                      className={`${styles.badge} ${
                                        lesson.hasAccess ? styles.badgeSuccess : styles.badgeDanger
                                      }`}
                                      style={{ fontSize: 10.5 }}
                                    >
                                      {lesson.hasAccess ? tr("Open", "Открыт") : tr("Closed", "Закрыт")}
                                    </span>
                                    <AccessSourceBadge
                                      matchedVia={lesson.matchedVia}
                                      grantedGroups={lesson.grantedGroups}
                                      inheritedFromModule={lesson.inheritedFromModule}
                                      tr={tr}
                                    />
                                  </div>
                                  <div style={{ fontSize: 11.5, color: "var(--wise-muted)" }}>
                                    {lesson.stageTitle}
                                  </div>
                                </div>
                              </div>

                              {canManage && (
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  {!lesson.hasAccess ? (
                                    <button
                                      type="button"
                                      className={styles.smallButton}
                                      disabled={lBusy}
                                      onClick={() => handleLessonAction(lesson.id, "ALLOW")}
                                      style={{ color: "var(--wise-success-text)" }}
                                    >
                                      <Unlock size={11} /> {tr("Open", "Открыть")}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className={styles.smallButton}
                                      disabled={lBusy}
                                      onClick={() => handleLessonAction(lesson.id, "DENY")}
                                      style={{ color: "var(--wise-danger-text)" }}
                                    >
                                      <Lock size={11} /> {tr("Close", "Закрыть")}
                                    </button>
                                  )}
                                  {lesson.individualOverride && (
                                    <button
                                      type="button"
                                      className={styles.smallButton}
                                      disabled={lBusy}
                                      onClick={() => handleLessonAction(lesson.id, "INHERIT")}
                                      title={tr("Inherit module/group rule", "Наследовать от модуля/группы")}
                                    >
                                      <RotateCcw size={11} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
