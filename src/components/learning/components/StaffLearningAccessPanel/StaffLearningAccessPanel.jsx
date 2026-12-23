"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  FolderOpen,
  PlayCircle,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";

import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import styles from "./StaffLearningAccessPanel.module.css";

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}

/**
 * Admin Panel — Learning Library Staff Access Management.
 * Allows Admin to grant and revoke access to Modules, Stages, or individual Lessons
 * for Curators and Mentors using multi-select checkboxes and a clear Save Changes action.
 */
export default function StaffLearningAccessPanel({ onAccessChanged }) {
  const { tr } = useLanguage();

  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Tree navigation & selection: { type: "module" | "stage" | "lesson", moduleId, stageId?, lessonId? }
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [expandedModules, setExpandedModules] = useState({});
  const [contentSearch, setContentSearch] = useState("");
  const [staffSearch, setStaffSearch] = useState("");

  // Checked staff user IDs keyed by selected target (avoids syncing state in effects)
  const [reloadTick, setReloadTick] = useState(0);
  const [draftState, setDraftState] = useState(null); // { key: string, userIds: Set<string> } | null

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const triggerReload = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    learningApi
      .getStaffAccess()
      .then((data) => {
        if (!active) return;
        const nextCurators = Array.isArray(data?.curators) ? data.curators : [];
        const nextMentors = Array.isArray(data?.mentors) ? data.mentors : [];
        const nextModules = Array.isArray(data?.modules) ? data.modules : [];
        setCurators(nextCurators);
        setMentors(nextMentors);
        setModules(nextModules);
        setDraftState(null);

        setSelectedTarget((prev) => {
          if (prev) {
            const mod = nextModules.find((m) => m.id === prev.moduleId);
            if (mod) {
              if (prev.type === "module") return prev;
              const st = (mod.stages || []).find((s) => s.id === prev.stageId);
              if (st) {
                if (prev.type === "stage") return prev;
                const les = (st.lessons || []).find((l) => l.id === prev.lessonId);
                if (les) return prev;
              }
            }
          }
          return nextModules[0]
            ? { type: "module", moduleId: nextModules[0].id }
            : null;
        });

        if (nextModules[0]) {
          setExpandedModules((prev) =>
            Object.keys(prev).length === 0 ? { [nextModules[0].id]: true } : prev,
          );
        }
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr(
                "Failed to load staff learning library access.",
                "Не удалось загрузить настройки доступа сотрудников.",
              ),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  // Resolve current target object and parent inherited grants
  const resolvedSelection = useMemo(() => {
    if (!selectedTarget) return null;
    const mod = modules.find((m) => m.id === selectedTarget.moduleId);
    if (!mod) return null;

    const moduleStaffSet = new Set(mod.staffUserIds || []);

    if (selectedTarget.type === "module") {
      return {
        type: "module",
        id: mod.id,
        title: mod.title,
        breadcrumb: tr("Entire Module", "Весь модуль"),
        directUserIds: moduleStaffSet,
        inheritedFromModule: new Set(),
        inheritedFromStage: new Set(),
      };
    }

    const stage = (mod.stages || []).find((s) => s.id === selectedTarget.stageId);
    if (!stage) return null;
    const stageStaffSet = new Set(stage.staffUserIds || []);

    if (selectedTarget.type === "stage") {
      return {
        type: "stage",
        id: stage.id,
        title: stage.title,
        breadcrumb: `${mod.title} / ${tr("Stage", "Раздел")}`,
        directUserIds: stageStaffSet,
        inheritedFromModule: moduleStaffSet,
        inheritedFromStage: new Set(),
      };
    }

    const lesson = (stage.lessons || []).find(
      (l) => l.id === selectedTarget.lessonId,
    );
    if (!lesson) return null;
    const lessonStaffSet = new Set(lesson.staffUserIds || []);

    return {
      type: "lesson",
      id: lesson.id,
      title: lesson.title,
      breadcrumb: `${mod.title} / ${stage.title}`,
      directUserIds: lessonStaffSet,
      inheritedFromModule: moduleStaffSet,
      inheritedFromStage: stageStaffSet,
    };
  }, [modules, selectedTarget, tr]);

  const selectionKey = resolvedSelection
    ? `${resolvedSelection.type}:${resolvedSelection.id}`
    : null;

  const draftUserIds = useMemo(() => {
    if (!resolvedSelection || !selectionKey) return new Set();
    if (draftState && draftState.key === selectionKey) {
      return draftState.userIds;
    }
    return new Set(resolvedSelection.directUserIds);
  }, [draftState, resolvedSelection, selectionKey]);

  const hasUnsavedChanges = useMemo(() => {
    if (!resolvedSelection) return false;
    return !setsEqual(draftUserIds, resolvedSelection.directUserIds);
  }, [draftUserIds, resolvedSelection]);

  const filteredModules = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter((mod) => {
      if ((mod.title || "").toLowerCase().includes(q)) return true;
      return (mod.stages || []).some(
        (st) =>
          (st.title || "").toLowerCase().includes(q) ||
          (st.lessons || []).some((l) => (l.title || "").toLowerCase().includes(q)),
      );
    });
  }, [modules, contentSearch]);

  const filteredCurators = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return curators;
    return curators.filter(
      (c) =>
        (c.fullName || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q),
    );
  }, [curators, staffSearch]);

  const filteredMentors = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return mentors;
    return mentors.filter(
      (m) =>
        (m.fullName || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q),
    );
  }, [mentors, staffSearch]);

  const updateDraft = (updater) => {
    if (!selectionKey || !resolvedSelection) return;
    setDraftState((prev) => {
      const base =
        prev && prev.key === selectionKey
          ? new Set(prev.userIds)
          : new Set(resolvedSelection.directUserIds);
      const next = updater(base);
      return { key: selectionKey, userIds: next };
    });
  };

  const toggleStaffUser = (userId) => {
    updateDraft((next) => {
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const selectAllForRole = (staffList) => {
    updateDraft((next) => {
      for (const s of staffList) next.add(s.userId);
      return next;
    });
  };

  const clearAllForRole = (staffList) => {
    updateDraft((next) => {
      for (const s of staffList) next.delete(s.userId);
      return next;
    });
  };

  const handleSaveChanges = async () => {
    if (!resolvedSelection || saving || !hasUnsavedChanges) return;
    setSaving(true);
    setError("");
    setNotice("");
    const userIdsArray = Array.from(draftUserIds);
    try {
      if (resolvedSelection.type === "module") {
        await learningApi.updateModuleStaffAccess(
          resolvedSelection.id,
          userIdsArray,
        );
      } else if (resolvedSelection.type === "stage") {
        await learningApi.updateStageStaffAccess(
          resolvedSelection.id,
          userIdsArray,
        );
      } else {
        await learningApi.updateLessonStaffAccess(
          resolvedSelection.id,
          userIdsArray,
        );
      }

      // Immediately reflect saved IDs locally and reload authoritative state
      setModules((prev) =>
        prev.map((mod) => {
          if (resolvedSelection.type === "module" && mod.id === resolvedSelection.id) {
            return { ...mod, staffUserIds: userIdsArray };
          }
          return {
            ...mod,
            stages: (mod.stages || []).map((st) => {
              if (resolvedSelection.type === "stage" && st.id === resolvedSelection.id) {
                return { ...st, staffUserIds: userIdsArray };
              }
              return {
                ...st,
                lessons: (st.lessons || []).map((l) =>
                  resolvedSelection.type === "lesson" && l.id === resolvedSelection.id
                    ? { ...l, staffUserIds: userIdsArray }
                    : l,
                ),
              };
            }),
          };
        }),
      );

      setDraftState(null);
      setNotice(
        tr(
          `Saved Learning Library access for "${resolvedSelection.title}".`,
          `Доступ к «${resolvedSelection.title}» успешно сохранён.`,
        ),
      );
      onAccessChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to save staff access changes.", "Не удалось сохранить изменения доступа."),
      );
    } finally {
      setSaving(false);
    }
  };

  const getEffectiveAccessInfo = (userId) => {
    const isDirect = draftUserIds.has(userId);
    const viaModule = Boolean(resolvedSelection?.inheritedFromModule?.has(userId));
    const viaStage = Boolean(resolvedSelection?.inheritedFromStage?.has(userId));
    return {
      isDirect,
      viaModule,
      viaStage,
      hasEffectiveAccess: isDirect || viaModule || viaStage,
    };
  };

  const curatorEffectiveCount = useMemo(
    () =>
      curators.filter((c) => {
        const isDirect = draftUserIds.has(c.userId);
        const viaMod = Boolean(resolvedSelection?.inheritedFromModule?.has(c.userId));
        const viaSt = Boolean(resolvedSelection?.inheritedFromStage?.has(c.userId));
        return isDirect || viaMod || viaSt;
      }).length,
    [curators, draftUserIds, resolvedSelection],
  );

  const mentorEffectiveCount = useMemo(
    () =>
      mentors.filter((m) => {
        const isDirect = draftUserIds.has(m.userId);
        const viaMod = Boolean(resolvedSelection?.inheritedFromModule?.has(m.userId));
        const viaSt = Boolean(resolvedSelection?.inheritedFromStage?.has(m.userId));
        return isDirect || viaMod || viaSt;
      }).length,
    [mentors, draftUserIds, resolvedSelection],
  );

  const renderStaffRoleCard = ({
    title,
    icon,
    allStaff,
    filteredStaff,
    effectiveCount,
    emptyLabel,
  }) => (
    <div className={styles.roleCard}>
      <div className={styles.roleCardHeader}>
        <span className={styles.roleCardTitle}>
          {icon}
          {title} ({effectiveCount}/{allStaff.length})
        </span>
        {allStaff.length > 0 && (
          <div className={styles.quickActions}>
            <button
              type="button"
              className={styles.linkBtn}
              disabled={saving}
              onClick={() => selectAllForRole(allStaff)}
            >
              {tr("Select all", "Выбрать всех")}
            </button>
            <button
              type="button"
              className={styles.linkBtn}
              disabled={saving}
              onClick={() => clearAllForRole(allStaff)}
            >
              {tr("Clear", "Снять")}
            </button>
          </div>
        )}
      </div>

      {filteredStaff.length === 0 ? (
        <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)" }}>
          {emptyLabel}
        </p>
      ) : (
        <div className={styles.staffList}>
          {filteredStaff.map((staff) => {
            const info = getEffectiveAccessInfo(staff.userId);
            const rowClass = info.isDirect
              ? `${styles.staffRow} ${styles.staffRowGranted}`
              : info.viaModule || info.viaStage
                ? `${styles.staffRow} ${styles.staffRowInherited}`
                : styles.staffRow;
            return (
              <label key={staff.userId} className={rowClass}>
                <input
                  type="checkbox"
                  checked={info.isDirect}
                  disabled={saving}
                  onChange={() => toggleStaffUser(staff.userId)}
                />
                <span className={styles.staffMeta}>
                  <span className={styles.staffName}>{staff.fullName}</span>
                  <span className={styles.staffEmail}>{staff.email}</span>
                </span>
                {info.isDirect ? (
                  <span className={styles.statusBadgeGranted}>
                    <Check size={10} style={{ verticalAlign: "-1px", marginRight: 3 }} />
                    {tr("Granted", "Доступ есть")}
                  </span>
                ) : info.viaModule ? (
                  <span className={styles.statusBadgeInherited}>
                    {tr("Via Module", "Через модуль")}
                  </span>
                ) : info.viaStage ? (
                  <span className={styles.statusBadgeInherited}>
                    {tr("Via Stage", "Через раздел")}
                  </span>
                ) : (
                  <span className={styles.statusBadgeRevoked}>
                    {tr("No access", "Нет доступа")}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className={styles.root}>
      {notice && (
        <div className={styles.bannerSuccess} role="status">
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
        <div className={styles.bannerError} role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className={styles.layoutGrid}>
        {/* Left: Content Hierarchy Selector (Modules -> Stages -> Lessons) */}
        <section className={styles.treePanel}>
          <div className={styles.treeHeader}>
            <span className={styles.treeTitle}>
              <BookOpen size={15} />
              {tr("Modules, Stages & Lessons", "Модули, разделы и уроки")}
            </span>
            <button
              type="button"
              className={adminStyles.smallButton}
              disabled={loading || saving}
              onClick={triggerReload}
              title={tr("Refresh", "Обновить")}
            >
              <RefreshCw size={12} />
            </button>
          </div>

          <div className={adminStyles.searchInputWrap}>
            <Search size={13} />
            <input
              type="text"
              value={contentSearch}
              onChange={(e) => setContentSearch(e.target.value)}
              placeholder={tr("Filter modules or lessons...", "Поиск модуля или урока...")}
            />
          </div>

          {loading ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)", margin: "6px 0" }}>
              {tr("Loading learning library...", "Загрузка библиотеки...")}
            </p>
          ) : filteredModules.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--wise-muted)", margin: "6px 0" }}>
              {tr("No active modules found.", "Активных модулей не найдено.")}
            </p>
          ) : (
            <div className={styles.treeList}>
              {filteredModules.map((mod) => {
                const isExpanded = Boolean(expandedModules[mod.id]);
                const isModActive =
                  selectedTarget?.type === "module" &&
                  selectedTarget.moduleId === mod.id;
                const modStaffCount = (mod.staffUserIds || []).length;
                const stages = mod.stages || [];

                return (
                  <div key={mod.id} className={styles.moduleNode}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        paddingLeft: 6,
                      }}
                    >
                      <button
                        type="button"
                        className={styles.expandBtn}
                        onClick={() =>
                          setExpandedModules((p) => ({
                            ...p,
                            [mod.id]: !p[mod.id],
                          }))
                        }
                        aria-label={tr("Toggle module stages", "Развернуть разделы")}
                      >
                        {isExpanded ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                      </button>
                      <button
                        type="button"
                        className={`${styles.nodeRow} ${
                          isModActive ? styles.nodeRowActive : ""
                        }`}
                        onClick={() =>
                          setSelectedTarget({ type: "module", moduleId: mod.id })
                        }
                      >
                        <BookOpen size={14} />
                        <span className={styles.nodeLabel} title={mod.title}>
                          {mod.title}
                        </span>
                        <span
                          className={`${styles.countPill} ${
                            modStaffCount > 0 ? styles.countPillGranted : ""
                          }`}
                        >
                          {modStaffCount}
                        </span>
                      </button>
                    </div>

                    {isExpanded && stages.length > 0 && (
                      <div className={styles.childrenList}>
                        {stages.map((st) => {
                          const isStageActive =
                            selectedTarget?.type === "stage" &&
                            selectedTarget.stageId === st.id;
                          const stStaffCount = (st.staffUserIds || []).length;
                          const lessons = st.lessons || [];
                          return (
                            <div key={st.id} className={styles.stageNode}>
                              <button
                                type="button"
                                className={`${styles.nodeRow} ${
                                  isStageActive ? styles.nodeRowActive : ""
                                }`}
                                onClick={() =>
                                  setSelectedTarget({
                                    type: "stage",
                                    moduleId: mod.id,
                                    stageId: st.id,
                                  })
                                }
                              >
                                <FolderOpen size={13} />
                                <span className={styles.nodeLabel} title={st.title}>
                                  {st.title}
                                </span>
                                {stStaffCount > 0 && (
                                  <span
                                    className={`${styles.countPill} ${styles.countPillGranted}`}
                                  >
                                    +{stStaffCount}
                                  </span>
                                )}
                              </button>

                              {lessons.length > 0 && (
                                <div className={styles.lessonsList}>
                                  {lessons.map((les) => {
                                    const isLesActive =
                                      selectedTarget?.type === "lesson" &&
                                      selectedTarget.lessonId === les.id;
                                    const lesStaffCount = (les.staffUserIds || []).length;
                                    return (
                                      <button
                                        key={les.id}
                                        type="button"
                                        className={`${styles.nodeRow} ${
                                          isLesActive ? styles.nodeRowActive : ""
                                        }`}
                                        onClick={() =>
                                          setSelectedTarget({
                                            type: "lesson",
                                            moduleId: mod.id,
                                            stageId: st.id,
                                            lessonId: les.id,
                                          })
                                        }
                                      >
                                        <PlayCircle size={12} />
                                        <span
                                          className={styles.nodeLabel}
                                          title={les.title}
                                        >
                                          {les.title}
                                        </span>
                                        {lesStaffCount > 0 && (
                                          <span
                                            className={`${styles.countPill} ${styles.countPillGranted}`}
                                          >
                                            +{lesStaffCount}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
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

        {/* Right: Learning Library Access Checkboxes for Curators & Mentors */}
        <section className={styles.accessPanel}>
          {!resolvedSelection ? (
            <div className={adminStyles.emptyState}>
              <ShieldCheck size={28} />
              <h3>{tr("Learning Library Access", "Доступ к библиотеке обучения")}</h3>
              <p>
                {tr(
                  "Select a module, stage, or lesson on the left to grant or revoke access for Curators and Mentors.",
                  "Выберите модуль, раздел или урок слева, чтобы настроить доступ для кураторов и менторов.",
                )}
              </p>
            </div>
          ) : (
            <>
              <div className={styles.accessHeader}>
                <div>
                  <div className={styles.scopePill}>
                    <ShieldCheck size={12} />
                    {resolvedSelection.type === "module"
                      ? tr("Learning Library Access · Entire Module", "Доступ к библиотеке · Весь модуль")
                      : resolvedSelection.type === "stage"
                        ? tr("Learning Library Access · Stage", "Доступ к библиотеке · Раздел")
                        : tr("Learning Library Access · Lesson", "Доступ к библиотеке · Урок")}
                  </div>
                  <h2 className={styles.accessTitle}>{resolvedSelection.title}</h2>
                  <p className={styles.accessSubtitle}>
                    {resolvedSelection.breadcrumb} —{" "}
                    {tr(
                      "Check Curators and Mentors who should have access. Revoking access immediately hides this content without deleting any learning records.",
                      "Отметьте кураторов и менторов, которым открыт доступ. Отзыв доступа сразу скрывает материал без удаления записей.",
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  className={adminStyles.primaryButton}
                  disabled={saving || !hasUnsavedChanges}
                  onClick={() => void handleSaveChanges()}
                >
                  <Save size={14} />
                  {saving
                    ? tr("Saving...", "Сохранение...")
                    : tr("Save Changes", "Сохранить изменения")}
                </button>
              </div>

              <div className={styles.summaryStrip}>
                <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                  <UserCheck size={12} /> {tr("Curators with access:", "Кураторы с доступом:")}{" "}
                  {curatorEffectiveCount}/{curators.length}
                </span>
                <span className={`${adminStyles.badge} ${adminStyles.badgePurple}`}>
                  <Compass size={12} /> {tr("Mentors with access:", "Менторы с доступом:")}{" "}
                  {mentorEffectiveCount}/{mentors.length}
                </span>
                <div className={adminStyles.searchInputWrap} style={{ marginLeft: "auto", maxWidth: 260 }}>
                  <Search size={13} />
                  <input
                    type="text"
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder={tr("Search curators or mentors...", "Поиск куратора или ментора...")}
                  />
                </div>
              </div>

              <div className={styles.roleSectionsGrid}>
                {renderStaffRoleCard({
                  title: tr("Curators", "Кураторы"),
                  icon: <UserCheck size={15} />,
                  allStaff: curators,
                  filteredStaff: filteredCurators,
                  effectiveCount: curatorEffectiveCount,
                  emptyLabel: tr("No curators found.", "Кураторы не найдены."),
                })}

                {renderStaffRoleCard({
                  title: tr("Mentors", "Менторы"),
                  icon: <Compass size={15} />,
                  allStaff: mentors,
                  filteredStaff: filteredMentors,
                  effectiveCount: mentorEffectiveCount,
                  emptyLabel: tr("No mentors found.", "Менторы не найдены."),
                })}
              </div>

              <div className={styles.footerBar}>
                {hasUnsavedChanges ? (
                  <span className={styles.unsavedHint}>
                    {tr(
                      "You have unsaved permission changes. Click Save Changes to apply.",
                      "Есть несохранённые изменения доступа. Нажмите «Сохранить изменения».",
                    )}
                  </span>
                ) : (
                  <span className={styles.savedHint}>
                    {tr(
                      "All access settings for this item are up to date.",
                      "Все настройки доступа для этого элемента актуальны.",
                    )}
                  </span>
                )}

                <div style={{ display: "flex", gap: 8 }}>
                  {hasUnsavedChanges && (
                    <button
                      type="button"
                      className={adminStyles.secondaryButton}
                      disabled={saving}
                      onClick={() => setDraftState(null)}
                    >
                      {tr("Reset", "Сбросить")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    disabled={saving || !hasUnsavedChanges}
                    onClick={() => void handleSaveChanges()}
                  >
                    <Save size={14} />
                    {saving
                      ? tr("Saving...", "Сохранение...")
                      : tr("Save Changes", "Сохранить изменения")}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
