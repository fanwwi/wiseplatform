"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Filter,
  FolderOpen,
  Lock,
  PlayCircle,
  RefreshCw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";

import adminStyles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import StaffMemberLearningAccessEditor, {
  formatGrantDate,
  resolveStaffModuleAccessList,
} from "../StaffMemberLearningAccessEditor/StaffMemberLearningAccessEditor";
import styles from "./StaffLearningAccessPanel.module.css";

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}

/**
 * Admin Panel — Clear Staff Learning Library Module Access Overview & Management.
 *
 * View 1 ("overview"): Separate Curators and Mentors sections with expandable staff cards,
 * exact per-module access statuses, scope/inheritance details, grant dates, search/filtering,
 * and one-click individual "Learning Library Access" multi-module management modal.
 *
 * View 2 ("by-content"): Granular Module / Stage / Lesson tree to inspect or assign
 * fine-grained stage or lesson permissions while clearly distinguishing inherited vs direct access.
 */
export default function StaffLearningAccessPanel({ onAccessChanged }) {
  const { tr, language } = useLanguage();
  const locale = language === "RU" ? "ru" : "en";

  const [curators, setCurators] = useState([]);
  const [mentors, setMentors] = useState([]);
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  // View mode: "overview" (Curators & Mentors expandable overview) | "by-content" (Granular Module/Stage/Lesson)
  const [viewMode, setViewMode] = useState("overview");

  // Overview filters & expand state
  const [staffSearch, setStaffSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL"); // "ALL" | "CURATOR" | "MENTOR"
  const [moduleFilterId, setModuleFilterId] = useState("ALL"); // "ALL" | moduleId
  const [accessStateFilter, setAccessStateFilter] = useState("ALL"); // "ALL" | "WITH_ACCESS" | "NO_MODULES"
  const [expandedStaffIds, setExpandedStaffIds] = useState({});
  const [managingStaffUserId, setManagingStaffUserId] = useState(null);

  // Granular content tree state
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [expandedModules, setExpandedModules] = useState({});
  const [contentSearch, setContentSearch] = useState("");
  const [contentStaffSearch, setContentStaffSearch] = useState("");
  const [draftState, setDraftState] = useState(null); // { key: string, userIds: Set<string> } | null

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const applyOverviewPayload = useCallback((data) => {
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
  }, []);

  const fetchOverview = useCallback(async () => {
    try {
      const data = await learningApi.getStaffAccess();
      applyOverviewPayload(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr(
              "Failed to load staff learning library access.",
              "Не удалось загрузить настройки доступа сотрудников.",
            ),
      );
    } finally {
      setLoading(false);
    }
  }, [applyOverviewPayload, tr]);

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
        applyOverviewPayload(data);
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
  }, [applyOverviewPayload, reloadTick, tr]);

  // Enrich each staff member with normalized per-module access details derived from DB records
  const enrichedCurators = useMemo(
    () =>
      curators.map((c) => {
        const moduleAccess = resolveStaffModuleAccessList(c, modules);
        const availableCount = moduleAccess.filter((m) => m.hasAccess).length;
        return { ...c, moduleAccess, availableCount };
      }),
    [curators, modules],
  );

  const enrichedMentors = useMemo(
    () =>
      mentors.map((m) => {
        const moduleAccess = resolveStaffModuleAccessList(m, modules);
        const availableCount = moduleAccess.filter((mod) => mod.hasAccess).length;
        return { ...m, moduleAccess, availableCount };
      }),
    [mentors, modules],
  );

  const allEnrichedStaff = useMemo(
    () => [...enrichedCurators, ...enrichedMentors],
    [enrichedCurators, enrichedMentors],
  );

  const managingStaffMember = useMemo(
    () => allEnrichedStaff.find((s) => s.userId === managingStaffUserId) || null,
    [allEnrichedStaff, managingStaffUserId],
  );

  const matchesOverviewFilters = useCallback(
    (staff) => {
      const q = staffSearch.trim().toLowerCase();
      if (
        q &&
        !(staff.fullName || "").toLowerCase().includes(q) &&
        !(staff.email || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      if (moduleFilterId !== "ALL") {
        const modEntry = staff.moduleAccess.find(
          (m) => m.moduleId === moduleFilterId,
        );
        if (!modEntry || !modEntry.hasAccess) return false;
      }
      if (accessStateFilter === "NO_MODULES" && staff.availableCount > 0) {
        return false;
      }
      if (accessStateFilter === "WITH_ACCESS" && staff.availableCount === 0) {
        return false;
      }
      return true;
    },
    [accessStateFilter, moduleFilterId, staffSearch],
  );

  const visibleCurators = useMemo(
    () =>
      roleFilter === "MENTOR"
        ? []
        : enrichedCurators.filter(matchesOverviewFilters),
    [enrichedCurators, matchesOverviewFilters, roleFilter],
  );

  const visibleMentors = useMemo(
    () =>
      roleFilter === "CURATOR"
        ? []
        : enrichedMentors.filter(matchesOverviewFilters),
    [enrichedMentors, matchesOverviewFilters, roleFilter],
  );

  const hasActiveFilters =
    Boolean(staffSearch.trim()) ||
    roleFilter !== "ALL" ||
    moduleFilterId !== "ALL" ||
    accessStateFilter !== "ALL";

  const resetOverviewFilters = () => {
    setStaffSearch("");
    setRoleFilter("ALL");
    setModuleFilterId("ALL");
    setAccessStateFilter("ALL");
  };

  const toggleStaffExpand = (userId) => {
    setExpandedStaffIds((prev) => ({ ...prev, [userId]: !prev[userId] }));
  };

  const expandAllVisible = () => {
    const next = {};
    for (const s of [...visibleCurators, ...visibleMentors]) {
      next[s.userId] = true;
    }
    setExpandedStaffIds(next);
  };

  const collapseAllVisible = () => {
    setExpandedStaffIds({});
  };

  // --- Granular content view computations ---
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
        grantedAtByUserId:
          mod.grantedAtByUserId || mod.staffAccess?.grantedAtByUserId || {},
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
        grantedAtByUserId:
          stage.grantedAtByUserId || stage.staffAccess?.grantedAtByUserId || {},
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
      grantedAtByUserId:
        lesson.grantedAtByUserId || lesson.staffAccess?.grantedAtByUserId || {},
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

  const filteredContentCurators = useMemo(() => {
    const q = contentStaffSearch.trim().toLowerCase();
    if (!q) return curators;
    return curators.filter(
      (c) =>
        (c.fullName || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q),
    );
  }, [curators, contentStaffSearch]);

  const filteredContentMentors = useMemo(() => {
    const q = contentStaffSearch.trim().toLowerCase();
    if (!q) return mentors;
    return mentors.filter(
      (m) =>
        (m.fullName || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q),
    );
  }, [mentors, contentStaffSearch]);

  const updateDraft = (updater) => {
    if (!selectionKey || !resolvedSelection) return;
    setDraftState((prev) => {
      const base =
        prev && prev.key === selectionKey
          ? new Set(prev.userIds)
          : new Set(resolvedSelection.directUserIds);
      return { key: selectionKey, userIds: updater(base) };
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

  const handleSaveGranularChanges = async () => {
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

      // Reload authoritative database state (including fresh grantedAt dates and accessSummary)
      await fetchOverview();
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
    const grantedAt = resolvedSelection?.grantedAtByUserId?.[userId] || null;
    return {
      isDirect,
      viaModule,
      viaStage,
      grantedAt,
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

  const renderStaffOverviewSection = ({
    roleType,
    title,
    icon,
    staffList,
    emptyText,
  }) => {
    const roleLabel =
      roleType === "MENTOR" ? tr("Mentor", "Ментор") : tr("Curator", "Куратор");

    return (
      <section className={styles.overviewSection}>
        <div className={styles.overviewSectionHeader}>
          <div className={styles.overviewSectionTitleGroup}>
            <span className={styles.overviewSectionTitle}>
              {icon}
              {title}
            </span>
            <span className={styles.countPill}>{staffList.length}</span>
          </div>
          <span className={styles.overviewSectionMeta}>
            {tr(
              `${staffList.filter((s) => s.availableCount > 0).length} with assigned modules`,
              `С открытыми модулями: ${staffList.filter((s) => s.availableCount > 0).length}`,
            )}
          </span>
        </div>

        {staffList.length === 0 ? (
          <div className={styles.emptyCard}>{emptyText}</div>
        ) : (
          <div className={styles.staffCardsList}>
            {staffList.map((staff) => {
              const isExpanded = Boolean(expandedStaffIds[staff.userId]);
              const accessibleMods = staff.moduleAccess.filter((m) => m.hasAccess);
              const totalModulesCount = modules.length;

              return (
                <div
                  key={staff.userId}
                  className={`${styles.staffCard} ${
                    isExpanded ? styles.staffCardExpanded : ""
                  }`}
                >
                  <div
                    className={styles.staffCardHead}
                    onClick={() => toggleStaffExpand(staff.userId)}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleStaffExpand(staff.userId);
                      }
                    }}
                  >
                    <span className={styles.expandChevron} aria-hidden="true">
                      {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </span>

                    <div className={styles.staffCardIdentity}>
                      <div className={styles.staffCardNameLine}>
                        <strong className={styles.staffCardName}>
                          {roleLabel}: {staff.fullName}
                        </strong>
                        <span className={styles.staffCardEmail}>{staff.email}</span>
                      </div>

                      {!isExpanded && (
                        <div className={styles.previewPillsRow}>
                          {accessibleMods.length === 0 ? (
                            <span className={styles.previewMuted}>
                              <Lock size={11} />{" "}
                              {tr("No modules assigned", "Нет назначенных модулей")}
                            </span>
                          ) : (
                            <>
                              {accessibleMods.slice(0, 4).map((m) => (
                                <span
                                  key={m.moduleId}
                                  className={
                                    m.accessStatus === "GRANTED"
                                      ? styles.moduleChipGranted
                                      : styles.moduleChipPartial
                                  }
                                >
                                  {m.moduleTitle}
                                  {m.accessStatus === "PARTIAL"
                                    ? ` (${tr("Partial", "Частично")})`
                                    : ""}
                                </span>
                              ))}
                              {accessibleMods.length > 4 && (
                                <span className={styles.previewMuted}>
                                  +{accessibleMods.length - 4} {tr("more", "ещё")}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className={styles.staffCardRight}>
                      <span
                        className={`${styles.availabilityBadge} ${
                          staff.availableCount > 0
                            ? styles.availabilityBadgeActive
                            : styles.availabilityBadgeEmpty
                        }`}
                      >
                        {tr(
                          `${staff.availableCount} of ${totalModulesCount} modules available`,
                          `${staff.availableCount} из ${totalModulesCount} модулей`,
                        )}
                      </span>
                      <button
                        type="button"
                        className={adminStyles.secondaryButton}
                        style={{ padding: "6px 11px", fontSize: 12.5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setManagingStaffUserId(staff.userId);
                        }}
                      >
                        <Settings2 size={13} />
                        {tr("Manage Access", "Настроить доступ")}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className={styles.staffCardBody}>
                      {staff.moduleAccess.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
                          {tr("No learning modules exist yet.", "Учебных модулей пока нет.")}
                        </p>
                      ) : (
                        <div className={styles.moduleBreakdownList}>
                          {staff.moduleAccess.map((entry) => {
                            const formattedDate = formatGrantDate(entry.grantedAt, locale);
                            return (
                              <div
                                key={entry.moduleId}
                                className={`${styles.moduleBreakdownRow} ${
                                  entry.accessStatus === "GRANTED"
                                    ? styles.moduleBreakdownGranted
                                    : entry.accessStatus === "PARTIAL"
                                      ? styles.moduleBreakdownPartial
                                      : styles.moduleBreakdownNone
                                }`}
                              >
                                <div className={styles.moduleBreakdownMain}>
                                  <div className={styles.moduleBreakdownTitleRow}>
                                    <BookOpen size={14} />
                                    <span className={styles.moduleBreakdownTitle}>
                                      {entry.moduleTitle}
                                    </span>
                                    {!entry.isActive && (
                                      <span className={styles.statusBadgeRevoked}>
                                        {tr("Inactive", "Неактивен")}
                                      </span>
                                    )}
                                  </div>

                                  <div className={styles.moduleBreakdownScope}>
                                    {entry.accessStatus === "GRANTED" ? (
                                      <span>
                                        {tr(
                                          `Full module access (${entry.stageCount} stage(s), ${entry.lessonCount} lesson(s) inherited from parent module)`,
                                          `Полный доступ к модулю (${entry.stageCount} разд., ${entry.lessonCount} урок. наследуются от родительского модуля)`,
                                        )}
                                      </span>
                                    ) : entry.accessStatus === "PARTIAL" ? (
                                      <span>
                                        {entry.grantedStages.length > 0 && (
                                          <>
                                            {tr("Specific stage(s):", "Выбранные разделы:")}{" "}
                                            <strong>
                                              {entry.grantedStages.map((s) => s.title).join(", ")}
                                            </strong>
                                            {entry.grantedLessons.length > 0 ? " · " : ""}
                                          </>
                                        )}
                                        {entry.grantedLessons.length > 0 && (
                                          <>
                                            {tr("Specific lesson(s):", "Выбранные уроки:")}{" "}
                                            <strong>
                                              {entry.grantedLessons
                                                .map((l) => `${l.stageTitle} / ${l.title}`)
                                                .join(", ")}
                                            </strong>
                                          </>
                                        )}
                                        {" — "}
                                        {entry.accessibleStageCount}/{entry.stageCount}{" "}
                                        {tr("stages", "разд.")} · {entry.accessibleLessonCount}/
                                        {entry.lessonCount} {tr("lessons", "урок.")}
                                      </span>
                                    ) : (
                                      <span>
                                        {tr(
                                          `Not assigned (${entry.stageCount} stage(s), ${entry.lessonCount} lesson(s))`,
                                          `Доступ не выдан (${entry.stageCount} разд., ${entry.lessonCount} урок.)`,
                                        )}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className={styles.moduleBreakdownRight}>
                                  {formattedDate && entry.hasAccess && (
                                    <span className={styles.grantDateMeta}>
                                      <Calendar size={12} />
                                      {tr("Granted", "Выдан")} {formattedDate}
                                    </span>
                                  )}
                                  {entry.accessStatus === "GRANTED" ? (
                                    <span className={styles.statusBadgeGranted}>
                                      <Check
                                        size={10}
                                        style={{ verticalAlign: "-1px", marginRight: 3 }}
                                      />
                                      {tr("Access granted", "Доступ открыт")}
                                    </span>
                                  ) : entry.accessStatus === "PARTIAL" ? (
                                    <span className={styles.statusBadgeInherited}>
                                      {entry.accessScope === "STAGE"
                                        ? tr("Limited to stages", "Доступ к разделам")
                                        : tr("Limited to lessons", "Доступ к урокам")}
                                    </span>
                                  ) : (
                                    <span className={styles.statusBadgeRevoked}>
                                      {tr("No access", "Нет доступа")}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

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
            const formattedDate = formatGrantDate(info.grantedAt, locale);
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
                  <span className={styles.staffEmail}>
                    {staff.email}
                    {info.isDirect && formattedDate
                      ? ` · ${tr("Granted", "Выдан")} ${formattedDate}`
                      : ""}
                  </span>
                </span>
                {info.isDirect ? (
                  <span className={styles.statusBadgeGranted}>
                    <Check size={10} style={{ verticalAlign: "-1px", marginRight: 3 }} />
                    {tr("Directly assigned", "Назначен напрямую")}
                  </span>
                ) : info.viaModule ? (
                  <span className={styles.statusBadgeInherited}>
                    {tr("Inherited from parent module", "Унаследовано от модуля")}
                  </span>
                ) : info.viaStage ? (
                  <span className={styles.statusBadgeInherited}>
                    {tr("Inherited from parent stage", "Унаследовано от раздела")}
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

      {/* Mode Switcher */}
      <div className={styles.topModeRow}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`${adminStyles.filterPill} ${
              viewMode === "overview" ? adminStyles.filterPillActive : ""
            }`}
            onClick={() => setViewMode("overview")}
          >
            <ShieldCheck size={13} />{" "}
            {tr("Staff Access Overview", "Обзор доступа сотрудников")}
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

        <button
          type="button"
          className={adminStyles.secondaryButton}
          style={{ padding: "6px 12px", fontSize: 12.5 }}
          disabled={loading || saving}
          onClick={triggerReload}
        >
          <RefreshCw size={13} /> {tr("Refresh", "Обновить")}
        </button>
      </div>

      {viewMode === "overview" ? (
        <>
          {/* Search & Filtering Bar */}
          <section className={styles.filterPanel}>
            <div className={styles.filterRow}>
              <div className={adminStyles.searchInputWrap} style={{ flex: "1 1 240px" }}>
                <Search size={14} />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder={tr(
                    "Search Curator or Mentor by name or email...",
                    "Поиск куратора или ментора по имени или email...",
                  )}
                />
              </div>

              <div className={styles.filterGroup}>
                <span className={styles.filterLabel}>
                  <Filter size={12} /> {tr("Role:", "Роль:")}
                </span>
                {[
                  { id: "ALL", en: "All", ru: "Все" },
                  { id: "CURATOR", en: "Curators", ru: "Кураторы" },
                  { id: "MENTOR", en: "Mentors", ru: "Менторы" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`${adminStyles.filterPill} ${
                      roleFilter === opt.id ? adminStyles.filterPillActive : ""
                    }`}
                    onClick={() => setRoleFilter(opt.id)}
                  >
                    {tr(opt.en, opt.ru)}
                  </button>
                ))}
              </div>

              <select
                className={styles.filterSelect}
                value={moduleFilterId}
                onChange={(e) => setModuleFilterId(e.target.value)}
                aria-label={tr("Filter by module access", "Фильтр по модулю")}
              >
                <option value="ALL">
                  {tr("All modules (any access)", "Все модули (любой доступ)")}
                </option>
                {modules.map((mod) => (
                  <option key={mod.id} value={mod.id}>
                    {tr("Has access to:", "Есть доступ к:")} {mod.title}
                  </option>
                ))}
              </select>

              <select
                className={styles.filterSelect}
                value={accessStateFilter}
                onChange={(e) => setAccessStateFilter(e.target.value)}
                aria-label={tr("Filter by assignment state", "Фильтр по наличию модулей")}
              >
                <option value="ALL">{tr("All access states", "Все сотрудники")}</option>
                <option value="WITH_ACCESS">
                  {tr("With assigned modules", "С назначенными модулями")}
                </option>
                <option value="NO_MODULES">
                  {tr("No assigned modules", "Без назначенных модулей")}
                </option>
              </select>
            </div>

            <div className={styles.filterMetaRow}>
              <div className={styles.summaryBadges}>
                <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                  <UserCheck size={12} /> {tr("Curators:", "Кураторы:")} {visibleCurators.length}/
                  {curators.length}
                </span>
                <span className={`${adminStyles.badge} ${adminStyles.badgePurple}`}>
                  <Compass size={12} /> {tr("Mentors:", "Менторы:")} {visibleMentors.length}/
                  {mentors.length}
                </span>
                <span className={adminStyles.badge}>
                  <BookOpen size={12} /> {tr("Total modules:", "Всего модулей:")} {modules.length}
                </span>
              </div>

              <div className={styles.quickActions}>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className={styles.linkBtn}
                    onClick={resetOverviewFilters}
                  >
                    {tr("Reset filters", "Сбросить фильтры")}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={expandAllVisible}
                >
                  {tr("Expand all", "Развернуть все")}
                </button>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={collapseAllVisible}
                >
                  {tr("Collapse all", "Свернуть все")}
                </button>
              </div>
            </div>
          </section>

          {loading ? (
            <div className={styles.emptyCard}>
              {tr("Loading staff learning access overview...", "Загрузка обзора доступа сотрудников...")}
            </div>
          ) : (
            <div className={styles.overviewSectionsStack}>
              {roleFilter !== "MENTOR" &&
                renderStaffOverviewSection({
                  roleType: "CURATOR",
                  title: tr("Curators", "Кураторы"),
                  icon: <UserCheck size={16} />,
                  staffList: visibleCurators,
                  emptyText: hasActiveFilters
                    ? tr(
                        "No curators match the current search or filter criteria.",
                        "Нет кураторов, подходящих под выбранные фильтры.",
                      )
                    : tr("No active curators found.", "Активных кураторов пока нет."),
                })}

              {roleFilter !== "CURATOR" &&
                renderStaffOverviewSection({
                  roleType: "MENTOR",
                  title: tr("Mentors", "Менторы"),
                  icon: <Compass size={16} />,
                  staffList: visibleMentors,
                  emptyText: hasActiveFilters
                    ? tr(
                        "No mentors match the current search or filter criteria.",
                        "Нет менторов, подходящих под выбранные фильтры.",
                      )
                    : tr("No active mentors found.", "Активных менторов пока нет."),
                })}
            </div>
          )}

          {/* Individual Staff "Learning Library Access" Modal */}
          {managingStaffMember && (
            <Modal
              title={`${
                managingStaffMember.role === "MENTOR"
                  ? tr("Mentor", "Ментор")
                  : tr("Curator", "Куратор")
              }: ${managingStaffMember.fullName}`}
              subtitle={tr(
                "Grant or revoke Learning Library modules. Changes take effect immediately across the Admin Panel, staff dashboard, and backend.",
                "Назначьте или отзовите доступ к модулям библиотеки. Изменения сразу синхронизируются в админ-панели, дашборде сотрудника и на сервере.",
              )}
              onClose={() => setManagingStaffUserId(null)}
              maxWidth={680}
            >
              <StaffMemberLearningAccessEditor
                staffMember={managingStaffMember}
                modules={modules}
                onSaved={async () => {
                  await fetchOverview();
                  onAccessChanged?.();
                }}
              />
            </Modal>
          )}
        </>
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

          {/* Right: Granular Checkboxes for Curators & Mentors */}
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
                        "Inherited permissions from parent modules or stages are clearly marked and kept separate from individually assigned permissions.",
                        "Унаследованные права от родительского модуля или раздела отмечены отдельно от индивидуальных назначений.",
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    className={adminStyles.primaryButton}
                    disabled={saving || !hasUnsavedChanges}
                    onClick={() => void handleSaveGranularChanges()}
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
                  <div
                    className={adminStyles.searchInputWrap}
                    style={{ marginLeft: "auto", maxWidth: 260 }}
                  >
                    <Search size={13} />
                    <input
                      type="text"
                      value={contentStaffSearch}
                      onChange={(e) => setContentStaffSearch(e.target.value)}
                      placeholder={tr("Search curators or mentors...", "Поиск куратора или ментора...")}
                    />
                  </div>
                </div>

                <div className={styles.roleSectionsGrid}>
                  {renderStaffRoleCard({
                    title: tr("Curators", "Кураторы"),
                    icon: <UserCheck size={15} />,
                    allStaff: curators,
                    filteredStaff: filteredContentCurators,
                    effectiveCount: curatorEffectiveCount,
                    emptyLabel: tr("No curators found.", "Кураторы не найдены."),
                  })}

                  {renderStaffRoleCard({
                    title: tr("Mentors", "Менторы"),
                    icon: <Compass size={15} />,
                    allStaff: mentors,
                    filteredStaff: filteredContentMentors,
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
                      onClick={() => void handleSaveGranularChanges()}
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
