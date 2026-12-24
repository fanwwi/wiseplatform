"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Calendar,
  Check,
  Save,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import styles from "../StaffLearningAccessPanel/StaffLearningAccessPanel.module.css";

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}

export function formatGrantDate(isoDate, locale = "en") {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleDateString(locale === "ru" ? "ru-RU" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * Computes normalized per-module access details for a staff user from the authoritative
 * `GET /learning/staff-access` payload (either backend `accessSummary` or raw `modules`).
 */
export function resolveStaffModuleAccessList(staffMember, modules = []) {
  if (
    staffMember?.accessSummary &&
    Array.isArray(staffMember.accessSummary.modules)
  ) {
    return staffMember.accessSummary.modules;
  }
  const uid = staffMember?.userId;
  if (!uid) return [];
  return (modules || []).map((mod) => {
    const stages = mod.stages || [];
    const totalStageCount = stages.length;
    const totalLessonCount = stages.reduce(
      (acc, st) => acc + (st.lessons || []).length,
      0,
    );
    const hasDirectModuleGrant = (mod.staffUserIds || []).includes(uid);
    const grantedStages = [];
    const grantedLessons = [];
    let accessibleStageCount = 0;
    let accessibleLessonCount = 0;

    for (const st of stages) {
      const hasDirectStageGrant = (st.staffUserIds || []).includes(uid);
      if (hasDirectStageGrant) {
        grantedStages.push({
          id: st.id,
          title: st.title,
          grantedAt:
            st.grantedAtByUserId?.[uid] ||
            st.staffAccess?.grantedAtByUserId?.[uid] ||
            null,
        });
      }
      let anyLessonGrant = false;
      for (const les of st.lessons || []) {
        const hasDirectLessonGrant = (les.staffUserIds || []).includes(uid);
        if (hasDirectLessonGrant) {
          anyLessonGrant = true;
          grantedLessons.push({
            id: les.id,
            stageId: st.id,
            stageTitle: st.title,
            title: les.title,
            grantedAt:
              les.grantedAtByUserId?.[uid] ||
              les.staffAccess?.grantedAtByUserId?.[uid] ||
              null,
          });
        }
        if (hasDirectModuleGrant || hasDirectStageGrant || hasDirectLessonGrant) {
          accessibleLessonCount += 1;
        }
      }
      if (hasDirectModuleGrant || hasDirectStageGrant || anyLessonGrant) {
        accessibleStageCount += 1;
      }
    }

    const hasPartial =
      !hasDirectModuleGrant &&
      (grantedStages.length > 0 || grantedLessons.length > 0);
    const accessStatus = hasDirectModuleGrant
      ? "GRANTED"
      : hasPartial
        ? "PARTIAL"
        : "NO_ACCESS";
    const accessScope = hasDirectModuleGrant
      ? "MODULE"
      : grantedStages.length > 0
        ? "STAGE"
        : grantedLessons.length > 0
          ? "LESSON"
          : "NONE";
    const moduleGrantedAt =
      mod.grantedAtByUserId?.[uid] ||
      mod.staffAccess?.grantedAtByUserId?.[uid] ||
      null;
    const partialDates = [
      ...grantedStages.map((s) => s.grantedAt),
      ...grantedLessons.map((l) => l.grantedAt),
    ]
      .filter(Boolean)
      .sort();

    return {
      moduleId: mod.id,
      moduleTitle: mod.title,
      description: mod.description || null,
      isActive: mod.isActive !== false,
      hasAccess: hasDirectModuleGrant || hasPartial,
      accessStatus,
      accessScope,
      grantedAt: hasDirectModuleGrant ? moduleGrantedAt : partialDates[0] || null,
      stageCount: totalStageCount,
      lessonCount: totalLessonCount,
      accessibleStageCount,
      accessibleLessonCount,
      inheritedFromModule: hasDirectModuleGrant,
      grantedStages,
      grantedLessons,
    };
  });
}

/**
 * Reusable Individual Staff "Learning Library Access" Editor.
 * Can either consume parent-loaded `staffMember` + `modules` OR self-load from
 * `GET /learning/staff-access` when given `staffUserId` (e.g. inside Mentor/Curator detail pages).
 */
export default function StaffMemberLearningAccessEditor({
  staffUserId,
  staffMember: externalStaffMember = null,
  modules: externalModules = null,
  onSaved,
  compact = false,
}) {
  const { tr, language } = useLanguage();
  const locale = language === "RU" ? "ru" : "en";

  const isControlled = Boolean(externalStaffMember && Array.isArray(externalModules));

  const [fetchedStaff, setFetchedStaff] = useState(null);
  const [fetchedModules, setFetchedModules] = useState([]);
  const [loading, setLoading] = useState(!isControlled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [moduleSearch, setModuleSearch] = useState("");
  const [draft, setDraft] = useState(null); // { userId: string, moduleIds: Set<string> } | null

  const effectiveUserId = externalStaffMember?.userId || staffUserId || null;

  const applyStandalonePayload = useCallback(
    (data) => {
      const allStaff = [
        ...(Array.isArray(data?.curators) ? data.curators : []),
        ...(Array.isArray(data?.mentors) ? data.mentors : []),
      ];
      const match = allStaff.find((s) => s.userId === effectiveUserId) || null;
      setFetchedStaff(match);
      setFetchedModules(Array.isArray(data?.modules) ? data.modules : []);
      setDraft(null);
      setError("");
    },
    [effectiveUserId],
  );

  const loadStandalone = useCallback(async () => {
    if (isControlled || !effectiveUserId) return;
    try {
      const data = await learningApi.getStaffAccess();
      applyStandalonePayload(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr(
              "Failed to load Learning Library access.",
              "Не удалось загрузить доступ к библиотеке обучения.",
            ),
      );
    } finally {
      setLoading(false);
    }
  }, [applyStandalonePayload, effectiveUserId, isControlled, tr]);

  useEffect(() => {
    if (isControlled || !effectiveUserId) return undefined;
    let active = true;
    learningApi
      .getStaffAccess()
      .then((data) => {
        if (!active) return;
        applyStandalonePayload(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr(
                "Failed to load Learning Library access.",
                "Не удалось загрузить доступ к библиотеке обучения.",
              ),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyStandalonePayload, effectiveUserId, isControlled, tr]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const staffMember = isControlled ? externalStaffMember : fetchedStaff;
  const modules = isControlled ? externalModules : fetchedModules;

  const moduleEntries = useMemo(
    () => resolveStaffModuleAccessList(staffMember, modules),
    [modules, staffMember],
  );

  const savedFullModuleIds = useMemo(
    () =>
      new Set(
        moduleEntries
          .filter((entry) => entry.accessStatus === "GRANTED")
          .map((entry) => entry.moduleId),
      ),
    [moduleEntries],
  );

  const partialModuleIds = useMemo(
    () =>
      new Set(
        moduleEntries
          .filter((entry) => entry.accessStatus === "PARTIAL")
          .map((entry) => entry.moduleId),
      ),
    [moduleEntries],
  );

  const draftModuleIds = useMemo(() => {
    if (!staffMember) return new Set();
    if (draft && draft.userId === staffMember.userId) {
      return draft.moduleIds;
    }
    return new Set(savedFullModuleIds);
  }, [draft, savedFullModuleIds, staffMember]);

  const hasUnsavedChanges = useMemo(() => {
    if (!staffMember) return false;
    if (!setsEqual(draftModuleIds, savedFullModuleIds)) return true;
    return Boolean(
      draft &&
        draft.userId === staffMember.userId &&
        partialModuleIds.size > 0,
    );
  }, [draft, draftModuleIds, partialModuleIds.size, savedFullModuleIds, staffMember]);

  const filteredEntries = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return moduleEntries;
    return moduleEntries.filter(
      (entry) =>
        (entry.moduleTitle || "").toLowerCase().includes(q) ||
        (entry.description || "").toLowerCase().includes(q),
    );
  }, [moduleEntries, moduleSearch]);

  const updateDraft = (updater) => {
    if (!staffMember) return;
    const uid = staffMember.userId;
    setDraft((prev) => {
      const base =
        prev && prev.userId === uid
          ? new Set(prev.moduleIds)
          : new Set(savedFullModuleIds);
      return { userId: uid, moduleIds: updater(base) };
    });
  };

  const toggleModule = (moduleId) => {
    updateDraft((next) => {
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  };

  const handleSave = async () => {
    if (!staffMember || saving || !hasUnsavedChanges) return;
    setSaving(true);
    setError("");
    setNotice("");
    const nextModuleIds = Array.from(draftModuleIds);
    try {
      await learningApi.setStaffMemberModules(staffMember.userId, nextModuleIds);
      setDraft(null);
      setNotice(
        tr(
          `Saved Learning Library access for ${staffMember.fullName} (${nextModuleIds.length} of ${moduleEntries.length} modules available).`,
          `Доступ к библиотеке обучения для ${staffMember.fullName} сохранён (доступно ${nextModuleIds.length} из ${moduleEntries.length} модулей).`,
        ),
      );
      if (isControlled) {
        await onSaved?.();
      } else {
        await loadStandalone();
        await onSaved?.();
      }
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

  if (loading) {
    return (
      <p style={{ margin: "8px 0", fontSize: 13, color: "var(--wise-muted)" }}>
        {tr("Loading Learning Library access...", "Загрузка доступа к библиотеке обучения...")}
      </p>
    );
  }

  if (!staffMember) {
    return (
      <p style={{ margin: "8px 0", fontSize: 13, color: "var(--wise-muted)" }}>
        {tr(
          "Learning Library access is available for active Curator and Mentor accounts.",
          "Настройка доступа к библиотеке доступна для активных аккаунтов кураторов и менторов.",
        )}
      </p>
    );
  }

  // Count of modules currently available (selected full modules + untouched partial modules if no draft edit yet)
  const effectiveAvailableCount = hasUnsavedChanges
    ? draftModuleIds.size
    : moduleEntries.filter((e) => e.hasAccess).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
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

      <div className={styles.accessHeader}>
        <div>
          <div className={styles.scopePill}>
            <ShieldCheck size={12} />
            {tr("Learning Library Access", "Доступ к библиотеке обучения")} ·{" "}
            {staffMember.role === "MENTOR"
              ? tr("Mentor", "Ментор")
              : tr("Curator", "Куратор")}
          </div>
          {!compact && (
            <h3 className={styles.accessTitle} style={{ fontSize: 17 }}>
              {staffMember.fullName}
            </h3>
          )}
          <p className={styles.accessSubtitle}>
            {tr(
              `${effectiveAvailableCount} of ${moduleEntries.length} modules available`,
              `Доступно модулей: ${effectiveAvailableCount} из ${moduleEntries.length}`,
            )}
            {!hasUnsavedChanges && partialModuleIds.size > 0
              ? ` · ${tr(
                  `${partialModuleIds.size} partial (stage/lesson)`,
                  `частичных (раздел/урок): ${partialModuleIds.size}`,
                )}`
              : ""}
          </p>
        </div>

        <button
          type="button"
          className={adminStyles.primaryButton}
          disabled={saving || !hasUnsavedChanges}
          onClick={() => void handleSave()}
        >
          <Save size={14} />
          {saving
            ? tr("Saving...", "Сохранение...")
            : tr("Save Changes", "Сохранить изменения")}
        </button>
      </div>

      <div className={styles.summaryStrip}>
        <span
          className={`${adminStyles.badge} ${
            effectiveAvailableCount > 0 ? adminStyles.badgeBlue : ""
          }`}
        >
          <BookOpen size={12} />{" "}
          {tr(
            `${effectiveAvailableCount} of ${moduleEntries.length} modules available`,
            `${effectiveAvailableCount} из ${moduleEntries.length} модулей доступно`,
          )}
        </span>
        <div className={styles.quickActions}>
          <button
            type="button"
            className={adminStyles.smallButton}
            disabled={saving || moduleEntries.length === 0}
            onClick={() =>
              updateDraft(() => new Set(moduleEntries.map((e) => e.moduleId)))
            }
          >
            {tr("Select All", "Выбрать все")}
          </button>
          <button
            type="button"
            className={adminStyles.smallButton}
            disabled={
              saving ||
              (draftModuleIds.size === 0 && partialModuleIds.size === 0)
            }
            onClick={() => updateDraft(() => new Set())}
          >
            {tr("Clear Selection", "Очистить выбор")}
          </button>
        </div>
        <div
          className={adminStyles.searchInputWrap}
          style={{ marginLeft: "auto", maxWidth: 240 }}
        >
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

        {filteredEntries.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: "var(--wise-muted)" }}>
            {tr("No learning modules found.", "Учебные модули не найдены.")}
          </p>
        ) : (
          <div className={styles.staffList} style={compact ? { maxHeight: 280 } : undefined}>
            {filteredEntries.map((entry) => {
              const checked = draftModuleIds.has(entry.moduleId);
              const isPartialUntouched =
                !checked && !hasUnsavedChanges && entry.accessStatus === "PARTIAL";
              const formattedDate = formatGrantDate(entry.grantedAt, locale);
              return (
                <label
                  key={entry.moduleId}
                  className={
                    checked
                      ? `${styles.staffRow} ${styles.staffRowGranted}`
                      : isPartialUntouched
                        ? `${styles.staffRow} ${styles.staffRowInherited}`
                        : styles.staffRow
                  }
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={saving}
                    onChange={() => toggleModule(entry.moduleId)}
                  />
                  <span className={styles.staffMeta}>
                    <span className={styles.staffName}>
                      {entry.moduleTitle}
                      {!entry.isActive && (
                        <span
                          style={{
                            marginLeft: 6,
                            fontSize: 11,
                            color: "var(--wise-muted)",
                          }}
                        >
                          ({tr("Inactive", "Неактивен")})
                        </span>
                      )}
                    </span>
                    <span className={styles.staffEmail}>
                      {checked
                        ? tr(
                            `Full module (${entry.stageCount} stage(s), ${entry.lessonCount} lesson(s) inherited from module)`,
                            `Весь модуль (${entry.stageCount} разд., ${entry.lessonCount} урок. — наследуются от модуля)`,
                          )
                        : isPartialUntouched
                          ? entry.grantedStages.length > 0
                            ? tr(
                                `Limited to stage(s): ${entry.grantedStages.map((s) => s.title).join(", ")}`,
                                `Ограничено разделами: ${entry.grantedStages.map((s) => s.title).join(", ")}`,
                              )
                            : tr(
                                `Limited to lesson(s): ${entry.grantedLessons.map((l) => l.title).join(", ")}`,
                                `Ограничено уроками: ${entry.grantedLessons.map((l) => l.title).join(", ")}`,
                              )
                          : `${entry.stageCount} ${tr("stage(s)", "раздел(ов)")} · ${entry.lessonCount} ${tr("lesson(s)", "урок(ов)")}`}
                      {formattedDate && (checked || isPartialUntouched) ? (
                        <span style={{ marginLeft: 8, display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <Calendar size={11} />
                          {tr("Granted", "Выдан")} {formattedDate}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  {checked ? (
                    <span className={styles.statusBadgeGranted}>
                      <Check
                        size={10}
                        style={{ verticalAlign: "-1px", marginRight: 3 }}
                      />
                      {tr("Access granted", "Доступ открыт")}
                    </span>
                  ) : isPartialUntouched ? (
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
        {hasUnsavedChanges ? (
          <span className={styles.unsavedHint}>
            {tr(
              "You have unsaved module access changes. Click Save Changes to apply.",
              "Есть несохранённые изменения доступа. Нажмите «Сохранить изменения».",
            )}
          </span>
        ) : (
          <span className={styles.savedHint}>
            {tr(
              "Learning Library permissions match the saved database records.",
              "Права доступа синхронизированы с базой данных.",
            )}
          </span>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          {hasUnsavedChanges && (
            <button
              type="button"
              className={adminStyles.secondaryButton}
              disabled={saving}
              onClick={() => setDraft(null)}
            >
              {tr("Reset", "Сбросить")}
            </button>
          )}
          <button
            type="button"
            className={adminStyles.primaryButton}
            disabled={saving || !hasUnsavedChanges}
            onClick={() => void handleSave()}
          >
            <Save size={14} />
            {saving
              ? tr("Saving...", "Сохранение...")
              : tr("Save Changes", "Сохранить изменения")}
          </button>
        </div>
      </div>
    </div>
  );
}
