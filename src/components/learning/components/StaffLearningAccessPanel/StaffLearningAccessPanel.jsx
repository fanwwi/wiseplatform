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

  // View mode: "by-staff" (select Curator/Mentor -> multi-select modules) | "by-content" (existing tree -> staff)
  const [viewMode, setViewMode] = useState("by-staff");
  const [selectedStaffUserId, setSelectedStaffUserId] = useState(null);
  const [moduleSearch, setModuleSearch] = useState("");
  const [staffModuleDraft, setStaffModuleDraft] = useState(null); // { userId: string, moduleIds: Set<string> } | null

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
        setStaffModuleDraft(null);

        const allNextStaff = [...nextCurators, ...nextMentors];
        setSelectedStaffUserId((prevId) => {
          if (prevId && allNextStaff.some((s) => s.userId === prevId)) {
            return prevId;
          }
          return allNextStaff[0]?.userId ?? null;
        });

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

  const allStaffMembers = useMemo(
    () => [...curators, ...mentors],
    [curators, mentors],
  );

  const selectedStaffMember = useMemo(
    () => allStaffMembers.find((s) => s.userId === selectedStaffUserId) || null,
    [allStaffMembers, selectedStaffUserId],
  );

  const savedModuleIdsForSelectedStaff = useMemo(() => {
    if (!selectedStaffMember) return new Set();
    const uid = selectedStaffMember.userId;
    return new Set(
      modules
        .filter((mod) => (mod.staffUserIds || []).includes(uid))
        .map((mod) => mod.id),
    );
  }, [modules, selectedStaffMember]);

  const partialModuleIdsForSelectedStaff = useMemo(() => {
    if (!selectedStaffMember) return new Set();
    const uid = selectedStaffMember.userId;
    return new Set(
      modules
        .filter((mod) => {
          if ((mod.staffUserIds || []).includes(uid)) return false;
          return (mod.stages || []).some(
            (st) =>
              (st.staffUserIds || []).includes(uid) ||
              (st.lessons || []).some((l) => (l.staffUserIds || []).includes(uid)),
          );
        })
        .map((mod) => mod.id),
    );
  }, [modules, selectedStaffMember]);

  const draftModuleIdsForSelectedStaff = useMemo(() => {
    if (!selectedStaffMember) return new Set();
    if (staffModuleDraft && staffModuleDraft.userId === selectedStaffMember.userId) {
      return staffModuleDraft.moduleIds;
    }
    return new Set(savedModuleIdsForSelectedStaff);
  }, [savedModuleIdsForSelectedStaff, selectedStaffMember, staffModuleDraft]);

  const hasUnsavedStaffModules = useMemo(() => {
    if (!selectedStaffMember) return false;
    if (
      !setsEqual(draftModuleIdsForSelectedStaff, savedModuleIdsForSelectedStaff)
    ) {
      return true;
    }
    // Also allow saving when the admin explicitly touched the draft (e.g. Clear Selection)
    // to clear partial stage/lesson-only grants.
    return Boolean(
      staffModuleDraft &&
        staffModuleDraft.userId === selectedStaffMember.userId &&
        partialModuleIdsForSelectedStaff.size > 0,
    );
  }, [
    draftModuleIdsForSelectedStaff,
    partialModuleIdsForSelectedStaff.size,
    savedModuleIdsForSelectedStaff,
    selectedStaffMember,
    staffModuleDraft,
  ]);

  const filteredModulesForStaffMode = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return modules;
    return modules.filter(
      (mod) =>
        (mod.title || "").toLowerCase().includes(q) ||
        (mod.description || "").toLowerCase().includes(q),
    );
  }, [moduleSearch, modules]);

  const updateStaffModuleDraft = (updater) => {
    if (!selectedStaffMember) return;
    const uid = selectedStaffMember.userId;
    setStaffModuleDraft((prev) => {
      const base =
        prev && prev.userId === uid
          ? new Set(prev.moduleIds)
          : new Set(savedModuleIdsForSelectedStaff);
      return { userId: uid, moduleIds: updater(base) };
    });
  };

  const toggleModuleForSelectedStaff = (moduleId) => {
    updateStaffModuleDraft((next) => {
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  };

  const handleSaveStaffMemberModules = async () => {
    if (!selectedStaffMember || saving || !hasUnsavedStaffModules) return;
    setSaving(true);
    setError("");
    setNotice("");
    const nextModuleIds = Array.from(draftModuleIdsForSelectedStaff);
    const uid = selectedStaffMember.userId;
    try {
      await learningApi.setStaffMemberModules(uid, nextModuleIds);
      const nextSet = new Set(nextModuleIds);
      setModules((prev) =>
        prev.map((mod) => {
          const current = new Set(mod.staffUserIds || []);
          if (nextSet.has(mod.id)) {
            current.add(uid);
            return { ...mod, staffUserIds: Array.from(current) };
          }
          current.delete(uid);
          // Mirror backend revocation of all nested stage/lesson grants outside the selected modules
          return {
            ...mod,
            staffUserIds: Array.from(current),
            stages: (mod.stages || []).map((st) => ({
              ...st,
              staffUserIds: (st.staffUserIds || []).filter((id) => id !== uid),
              lessons: (st.lessons || []).map((l) => ({
                ...l,
                staffUserIds: (l.staffUserIds || []).filter((id) => id !== uid),
              })),
            })),
          };
        }),
      );
      setStaffModuleDraft(null);
      setNotice(
        tr(
          `Saved Learning Library module access for ${selectedStaffMember.fullName} (${nextModuleIds.length} module(s)).`,
          `Доступ к модулям для ${selectedStaffMember.fullName} сохранён (${nextModuleIds.length}).`,
        ),
      );
      onAccessChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to save module access.", "Не удалось сохранить доступ к модулям."),
      );
    } finally {
      setSaving(false);
    }
  };

  const getGrantedModuleCountForStaff = useCallback(
    (userId) =>
      modules.filter((mod) => {
        if ((mod.staffUserIds || []).includes(userId)) return true;
        return (mod.stages || []).some(
          (st) =>
            (st.staffUserIds || []).includes(userId) ||
            (st.lessons || []).some((l) => (l.staffUserIds || []).includes(userId)),
        );
      }).length,
    [modules],
  );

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

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button
          type="button"
          className={`${adminStyles.filterPill} ${
            viewMode === "by-staff" ? adminStyles.filterPillActive : ""
          }`}
          onClick={() => setViewMode("by-staff")}
        >
          <UserCheck size={13} />{" "}
          {tr("Select Learning Modules by Staff Member", "Выбор модулей для сотрудника")}
        </button>
        <button
          type="button"
          className={`${adminStyles.filterPill} ${
            viewMode === "by-content" ? adminStyles.filterPillActive : ""
          }`}
          onClick={() => setViewMode("by-content")}
        >
          <BookOpen size={13} />{" "}
          {tr("Granular Access by Module / Stage / Lesson", "Доступ по модулю / разделу / уроку")}
        </button>
      </div>

      {viewMode === "by-staff" ? (
        <div className={styles.layoutGrid}>
          {/* Left: Curators & Mentors list */}
          <section className={styles.treePanel}>
            <div className={styles.treeHeader}>
              <span className={styles.treeTitle}>
                <UserCheck size={15} />
                {tr("Curators & Mentors", "Кураторы и менторы")}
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
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder={tr("Search curator or mentor...", "Поиск куратора или ментора...")}
              />
            </div>

            {loading ? (
              <p style={{ fontSize: 13, color: "var(--wise-muted)", margin: "6px 0" }}>
                {tr("Loading staff...", "Загрузка сотрудников...")}
              </p>
            ) : filteredCurators.length === 0 && filteredMentors.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--wise-muted)", margin: "6px 0" }}>
                {tr("No active Curators or Mentors found.", "Активные кураторы и менторы не найдены.")}
              </p>
            ) : (
              <div className={styles.treeList}>
                {filteredCurators.length > 0 && (
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-muted)", padding: "4px 6px", textTransform: "uppercase" }}>
                    {tr("Curators", "Кураторы")} ({filteredCurators.length})
                  </div>
                )}
                {filteredCurators.map((staff) => {
                  const isActive = selectedStaffUserId === staff.userId;
                  const count = getGrantedModuleCountForStaff(staff.userId);
                  return (
                    <button
                      key={staff.userId}
                      type="button"
                      className={`${styles.nodeRow} ${isActive ? styles.nodeRowActive : ""}`}
                      style={{ borderRadius: 8, border: "1px solid var(--wise-border)" }}
                      onClick={() => setSelectedStaffUserId(staff.userId)}
                    >
                      <UserCheck size={14} />
                      <span className={styles.nodeLabel} title={`${staff.fullName} (${staff.email})`}>
                        {staff.fullName}
                      </span>
                      <span className={`${styles.countPill} ${count > 0 ? styles.countPillGranted : ""}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}

                {filteredMentors.length > 0 && (
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--wise-muted)", padding: "8px 6px 4px", textTransform: "uppercase" }}>
                    {tr("Mentors", "Менторы")} ({filteredMentors.length})
                  </div>
                )}
                {filteredMentors.map((staff) => {
                  const isActive = selectedStaffUserId === staff.userId;
                  const count = getGrantedModuleCountForStaff(staff.userId);
                  return (
                    <button
                      key={staff.userId}
                      type="button"
                      className={`${styles.nodeRow} ${isActive ? styles.nodeRowActive : ""}`}
                      style={{ borderRadius: 8, border: "1px solid var(--wise-border)" }}
                      onClick={() => setSelectedStaffUserId(staff.userId)}
                    >
                      <Compass size={14} />
                      <span className={styles.nodeLabel} title={`${staff.fullName} (${staff.email})`}>
                        {staff.fullName}
                      </span>
                      <span className={`${styles.countPill} ${count > 0 ? styles.countPillGranted : ""}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right: Multiple Module Selection Checkboxes */}
          <section className={styles.accessPanel}>
            {!selectedStaffMember ? (
              <div className={adminStyles.emptyState}>
                <ShieldCheck size={28} />
                <h3>{tr("Select learning modules", "Выберите учебные модули")}</h3>
                <p>
                  {tr(
                    "Choose a Curator or Mentor on the left to grant or revoke multiple Learning Library modules at once.",
                    "Выберите куратора или ментора слева, чтобы назначить или отозвать доступ сразу к нескольким модулям.",
                  )}
                </p>
              </div>
            ) : (
              <>
                <div className={styles.accessHeader}>
                  <div>
                    <div className={styles.scopePill}>
                      <ShieldCheck size={12} />
                      {selectedStaffMember.role === "MENTOR"
                        ? tr("Mentor · Learning Library Modules", "Ментор · Модули библиотеки")
                        : tr("Curator · Learning Library Modules", "Куратор · Модули библиотеки")}
                    </div>
                    <h2 className={styles.accessTitle}>{selectedStaffMember.fullName}</h2>
                    <p className={styles.accessSubtitle}>
                      {selectedStaffMember.email} —{" "}
                      {tr(
                        "Select learning modules to grant access. Previously granted modules are pre-checked. Revoking access preserves all historical records.",
                        "Отметьте учебные модули для предоставления доступа. Ранее выданные модули уже отмечены. Отзыв доступа не удаляет историю.",
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    disabled={saving || !hasUnsavedStaffModules}
                    onClick={() => void handleSaveStaffMemberModules()}
                  >
                    <Save size={14} />
                    {saving
                      ? tr("Saving...", "Сохранение...")
                      : tr("Save Changes", "Сохранить изменения")}
                  </button>
                </div>

                <div className={styles.summaryStrip}>
                  <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                    <BookOpen size={12} />{" "}
                    {tr("Selected modules:", "Выбрано модулей:")}{" "}
                    {draftModuleIdsForSelectedStaff.size}/{modules.length}
                  </span>
                  <div className={styles.quickActions}>
                    <button
                      type="button"
                      className={adminStyles.smallButton}
                      disabled={saving || modules.length === 0}
                      onClick={() =>
                        updateStaffModuleDraft(
                          () => new Set(modules.map((m) => m.id)),
                        )
                      }
                    >
                      {tr("Select All", "Выбрать все")}
                    </button>
                    <button
                      type="button"
                      className={adminStyles.smallButton}
                      disabled={saving || draftModuleIdsForSelectedStaff.size === 0}
                      onClick={() => updateStaffModuleDraft(() => new Set())}
                    >
                      {tr("Clear Selection", "Очистить выбор")}
                    </button>
                  </div>
                  <div className={adminStyles.searchInputWrap} style={{ marginLeft: "auto", maxWidth: 260 }}>
                    <Search size={13} />
                    <input
                      type="text"
                      value={moduleSearch}
                      onChange={(e) => setModuleSearch(e.target.value)}
                      placeholder={tr("Filter learning modules...", "Поиск модуля...")}
                    />
                  </div>
                </div>

                <div className={styles.roleCard}>
                  <div className={styles.roleCardHeader}>
                    <span className={styles.roleCardTitle}>
                      <BookOpen size={15} />
                      {tr("Select learning modules", "Выберите учебные модули")}
                    </span>
                  </div>

                  {filteredModulesForStaffMode.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
                      {tr("No active learning modules found.", "Активных модулей не найдено.")}
                    </p>
                  ) : (
                    <div className={styles.staffList}>
                      {filteredModulesForStaffMode.map((mod) => {
                        const checked = draftModuleIdsForSelectedStaff.has(mod.id);
                        const hasPartialChildGrant =
                          !checked && partialModuleIdsForSelectedStaff.has(mod.id);
                        const stageCount = (mod.stages || []).length;
                        const lessonCount = (mod.stages || []).reduce(
                          (acc, st) => acc + (st.lessons || []).length,
                          0,
                        );
                        return (
                          <label
                            key={mod.id}
                            className={
                              checked
                                ? `${styles.staffRow} ${styles.staffRowGranted}`
                                : styles.staffRow
                            }
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={saving}
                              onChange={() => toggleModuleForSelectedStaff(mod.id)}
                            />
                            <span className={styles.staffMeta}>
                              <span className={styles.staffName}>
                                {mod.title}
                                {mod.isActive === false && (
                                  <span style={{ marginLeft: 6, fontSize: 11, color: "var(--wise-muted)" }}>
                                    ({tr("Inactive", "Неактивен")})
                                  </span>
                                )}
                              </span>
                              <span className={styles.staffEmail}>
                                {stageCount} {tr("stage(s)", "раздел(ов)")} · {lessonCount}{" "}
                                {tr("lesson(s)", "урок(ов)")}
                              </span>
                            </span>
                            {checked ? (
                              <span className={styles.statusBadgeGranted}>
                                <Check size={10} style={{ verticalAlign: "-1px", marginRight: 3 }} />
                                {tr("Granted", "Доступ есть")}
                              </span>
                            ) : hasPartialChildGrant ? (
                              <span className={styles.statusBadgeInherited}>
                                {tr("Partial (Stage/Lesson)", "Частичный (раздел/урок)")}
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

                <div className={styles.footerBar}>
                  {hasUnsavedStaffModules ? (
                    <span className={styles.unsavedHint}>
                      {tr(
                        "You have unsaved module access changes. Click Save Changes to persist.",
                        "Есть несохранённые изменения доступа к модулям. Нажмите «Сохранить изменения».",
                      )}
                    </span>
                  ) : (
                    <span className={styles.savedHint}>
                      {tr(
                        "Module permissions for this staff member are saved.",
                        "Доступ к модулям для этого сотрудника сохранён.",
                      )}
                    </span>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    {hasUnsavedStaffModules && (
                      <button
                        type="button"
                        className={adminStyles.secondaryButton}
                        disabled={saving}
                        onClick={() => setStaffModuleDraft(null)}
                      >
                        {tr("Reset", "Сбросить")}
                      </button>
                    )}
                    <button
                      type="button"
                      className={adminStyles.primaryButton}
                      disabled={saving || !hasUnsavedStaffModules}
                      onClick={() => void handleSaveStaffMemberModules()}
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
      ) : (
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
      )}
    </div>
  );
}
