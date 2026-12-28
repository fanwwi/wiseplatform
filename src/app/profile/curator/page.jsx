"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  Clock3,
  History,
  Languages,
  Lock,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  Search,
  Settings,
  TrendingUp,
  UserRound,
  Users,
  X,
} from "lucide-react";

import styles from "./CuratorProfile.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import PresenceBadge from "../../../components/common/PresenceBadge";
import WiseSelect from "../../../components/common/WiseSelect";
import AccountTimezoneCard from "../../../components/common/AccountTimezoneCard";
import ResourcesWorkspace from "../../../components/resources/ResourcesWorkspace";
import GoogleCalendarSettings from "../../../components/integrations/GoogleCalendarSettings/GoogleCalendarSettings";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { curatorsApi } from "../../../lib/services/curatorsApi";
import { reportsApi } from "../../../lib/services/reportsApi";
import {
  DEFAULT_TIMEZONE,
  getTimezoneOptions,
  resolveDefaultTimezone,
} from "../../../lib/timezoneUtils";
import { toSafeAppHref, toSafeHttpsUrl } from "../../../lib/urlSafety";

const curatorTabs = [
  { id: "overview", en: "Profile & Workload", ru: "Профиль и нагрузка", icon: UserRound },
  { id: "students", en: "My Students", ru: "Мои студенты", icon: Users },
  { id: "resources", en: "Resources", ru: "Ресурсы", icon: BookOpen },
  { id: "activity", en: "My Activity", ru: "Моя активность", icon: History },
  { id: "settings", en: "Settings", ru: "Настройки", icon: Settings },
];

export default function CuratorProfilePage() {
  const { user, isLoading: authLoading, getCurrentUser } = useAuth();
  const { lang, setLang, tr } = useLanguage();
  const curatorId = user?.curatorProfileId || null;

  const [curator, setCurator] = useState(null);
  const [workload, setWorkload] = useState(null);
  const [assignedRows, setAssignedRows] = useState([]);
  const [activities, setActivities] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      const tab = qs.get("tab");
      if (tab && curatorTabs.some((t) => t.id === tab)) return tab;
      if (qs.get("calendar") || qs.get("calendar_error")) return "settings";
    }
    return "overview";
  });
  const [studentSearch, setStudentSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");

  // Permitted self-profile edit modal (NEVER includes capacity or status)
  const [showEditModal, setShowEditModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [profileForm, setProfileForm] = useState({
    fullName: "",
    phone: "",
    photoUrl: "",
    specialization: "",
    region: "",
    bio: "",
    timezone: DEFAULT_TIMEZONE,
    locale: "EN",
  });

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5500);
    return () => clearTimeout(t);
  }, [feedback]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authLoading || !curatorId) return;
    let active = true;

    async function load() {
      try {
        const [profileData, workloadData, studentsRes, logs] = await Promise.all([
          curatorsApi.getById(curatorId),
          curatorsApi.getMyWorkload(),
          curatorsApi.getMyStudents({ page: 1, limit: 100 }),
          reportsApi.listActivityLogs({ limit: 25 }).catch(() => []),
        ]);
        if (!active) return;
        setCurator(profileData);
        setWorkload(workloadData);
        setAssignedRows((studentsRes.data || []).filter((r) => r.student));
        setActivities(logs);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Could not load curator profile.", "Не удалось загрузить профиль куратора."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [authLoading, curatorId, reloadTick, tr]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return assignedRows.filter((row) => {
      if (roleFilter !== "ALL" && row.assignmentRole !== roleFilter) return false;
      if (q) {
        const s = row.student;
        const hay = `${s.name} ${s.email} ${s.major || ""} ${s.targetCountry || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assignedRows, studentSearch, roleFilter]);

  function openEditModal() {
    if (!curator) return;
    setModalError("");
    setProfileForm({
      fullName: curator.fullName || curator.name || "",
      phone: curator.phone || "",
      photoUrl: curator.photoUrl || "",
      specialization: curator.specialization || "",
      region: curator.region || "",
      bio: curator.bio || "",
      timezone: resolveDefaultTimezone(curator.timezone),
      locale: curator.locale || "EN",
    });
    setShowEditModal(true);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (!curatorId) return;
    setSaving(true);
    setModalError("");
    try {
      // Strictly send ONLY curator-editable self fields (NEVER email, capacity, or status).
      await curatorsApi.update(curatorId, {
        fullName: profileForm.fullName,
        phone: profileForm.phone,
        photoUrl: profileForm.photoUrl.trim() ? profileForm.photoUrl.trim() : null,
        specialization: profileForm.specialization,
        region: profileForm.region,
        bio: profileForm.bio,
        timezone: profileForm.timezone,
        locale: profileForm.locale,
      });
      await getCurrentUser({ skipAuthRefresh: true }).catch(() => {});
      setShowEditModal(false);
      setFeedback({
        type: "success",
        text: tr("Profile updated successfully.", "Профиль успешно обновлён."),
      });
      reload();
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Could not update profile.", "Не удалось обновить профиль."),
      );
    } finally {
      setSaving(false);
    }
  }

  if ((authLoading || (Boolean(curatorId) && loading)) && !curator) {
    return (
      <div className={adminStyles.panel}>
        <div className={adminStyles.emptyState}>
          <UserRound size={28} />
          <h3>{tr("Loading curator profile...", "Загрузка профиля куратора...")}</h3>
        </div>
      </div>
    );
  }

  if (error && !curator) {
    return (
      <div className={adminStyles.panel}>
        <div className={adminStyles.emptyState}>
          <h3>{tr("Unable to load curator profile", "Ошибка загрузки профиля")}</h3>
          <p>{error}</p>
          <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Retry", "Повторить")}
          </button>
        </div>
      </div>
    );
  }

  if (!curator) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {feedback && (
        <div
          role="status"
          style={{
            padding: "12px 16px",
            borderRadius: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "var(--wise-success-bg)",
            color: "var(--wise-success-text)",
            border: "1px solid var(--wise-success-border)",
          }}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Profile Header */}
      <section className={adminStyles.panel}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {(() => {
              const safePhoto =
                curator.photoUrl
                  ? toSafeAppHref(curator.photoUrl, null) ||
                    toSafeHttpsUrl(curator.photoUrl)
                  : null;
              return (
                <div
                  className={adminStyles.avatarSm}
                  style={{
                    width: 60,
                    height: 60,
                    fontSize: 20,
                    overflow: "hidden",
                    padding: 0,
                  }}
                  aria-label={curator.name}
                >
                  {safePhoto ? (
                    <img
                      src={safePhoto}
                      alt={curator.name}
                      referrerPolicy="no-referrer"
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  ) : (
                    curator.initials
                  )}
                </div>
              );
            })()}
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 23, color: "var(--wise-navy)" }}>
                  {curator.name}
                </h1>
                <StatusBadge value={curator.status} />
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 14,
                  marginTop: 6,
                  fontSize: 13,
                  color: "var(--wise-muted)",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Mail size={14} /> {curator.email}
                </span>
                {curator.phone && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Phone size={14} /> {curator.phone}
                  </span>
                )}
                {(curator.specialization || curator.region) && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Briefcase size={14} />{" "}
                    {[curator.specialization, curator.region].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className={adminStyles.headerActions}>
            <Link
              href="/curator/archive"
              className={adminStyles.secondaryButton}
            >
              {tr("Archive", "Архив")}
            </Link>
            <button
              type="button"
              className={adminStyles.secondaryButton}
              onClick={reload}
              disabled={loading}
            >
              <RefreshCw size={14} />
              {tr("Refresh", "Обновить")}
            </button>
            <button
              type="button"
              className={adminStyles.primaryButton}
              onClick={openEditModal}
            >
              <Pencil size={14} />
              {tr("Edit Profile", "Редактировать профиль")}
            </button>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className={adminStyles.filterGroup}>
        {curatorTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`${adminStyles.filterPill} ${
                activeTab === tab.id ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={14} />
              {tr(tab.en, tab.ru)}
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW & WORKLOAD */}
      {activeTab === "overview" && (
        <>
          <section className={adminStyles.statsGrid4}>
            <div className={adminStyles.statCard}>
              <div className={`${adminStyles.statIcon} ${adminStyles.primary}`}>
                <Users size={20} />
              </div>
              <div className={adminStyles.statInfo}>
                <span>{tr("Assigned Students", "Назначенные студенты")}</span>
                <strong>{workload?.activeStudentCount ?? 0}</strong>
              </div>
            </div>

            <div className={adminStyles.statCard}>
              <div className={`${adminStyles.statIcon} ${adminStyles.purple}`}>
                <TrendingUp size={20} />
              </div>
              <div className={adminStyles.statInfo}>
                <span>{tr("Capacity Utilization", "Загрузка квоты")}</span>
                <strong>{workload?.workloadUtilizationPercent ?? 0}%</strong>
                <small style={{ color: "var(--wise-muted)", fontSize: 11.5 }}>
                  {workload?.activePrimaryCount ?? 0} / {workload?.capacity ?? curator.capacity}
                </small>
              </div>
            </div>

            <div className={adminStyles.statCard}>
              <div className={`${adminStyles.statIcon} ${adminStyles.success}`}>
                <Clock3 size={20} />
              </div>
              <div className={adminStyles.statInfo}>
                <span>{tr("Avg. Student Progress", "Средний прогресс")}</span>
                <strong>{workload?.averageStudentProgressPercent ?? 0}%</strong>
              </div>
            </div>

            <div className={adminStyles.statCard}>
              <div className={`${adminStyles.statIcon} ${adminStyles.warning}`}>
                <AlertCircle size={20} />
              </div>
              <div className={adminStyles.statInfo}>
                <span>{tr("Pending / Overdue Tasks", "Проверка / Просрочено")}</span>
                <strong>
                  {workload?.pendingReviewsCount ?? 0} / {workload?.overdueAssignmentsCount ?? 0}
                </strong>
              </div>
            </div>
          </section>

          <div className={adminStyles.twoColGrid}>
            <section className={adminStyles.panel}>
              <div className={adminStyles.panelHeader}>
                <div>
                  <h2>{tr("Curator Details", "Информация о кураторе")}</h2>
                </div>
              </div>
              <div className={adminStyles.listStack}>
                <div className={adminStyles.listRow}>
                  <span>{tr("Specialization", "Специализация")}</span>
                  <strong>{curator.specialization || "—"}</strong>
                </div>
                <div className={adminStyles.listRow}>
                  <span>{tr("Region", "Регион")}</span>
                  <strong>{curator.region || "—"}</strong>
                </div>
                <div className={adminStyles.listRow}>
                  <span>{tr("Timezone / Locale", "Часовой пояс / язык")}</span>
                  <strong>
                    {curator.timezone} · {curator.locale}
                  </strong>
                </div>
                <div className={adminStyles.listRow}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Lock size={12} /> {tr("Capacity (Admin-managed)", "Квота (управляет Admin)")}
                  </span>
                  <strong>{curator.capacity}</strong>
                </div>
                <div className={adminStyles.listRow}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Lock size={12} /> {tr("Account Status (Admin-managed)", "Статус (управляет Admin)")}
                  </span>
                  <StatusBadge value={curator.status} />
                </div>
              </div>
              {curator.bio && (
                <p style={{ marginTop: 14, fontSize: 13.5, color: "var(--wise-text-secondary)", lineHeight: 1.6 }}>
                  {curator.bio}
                </p>
              )}
            </section>

            <section className={adminStyles.panel}>
              <div className={adminStyles.panelHeader}>
                <div>
                  <h2>{tr("Student Progress Breakdown", "Прогресс назначенных студентов")}</h2>
                </div>
              </div>
              {(workload?.students || []).length === 0 ? (
                <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
                  {tr("No active students assigned yet.", "Активных назначенных студентов пока нет.")}
                </p>
              ) : (
                <div className={adminStyles.listStack}>
                  {workload.students.map((s) => (
                    <div key={s.studentId} className={adminStyles.listRow}>
                      <div>
                        <Link
                          href={`/curator/students/${s.studentId}`}
                          style={{ fontWeight: 600, color: "var(--wise-accent-text)" }}
                        >
                          {s.fullName}
                        </Link>
                        <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                          {s.email}
                        </div>
                      </div>
                      <strong style={{ color: "var(--wise-navy)" }}>
                        {s.weightedProgressPercent}%
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* TAB: MY STUDENTS */}
      {activeTab === "students" && (
        <section className={adminStyles.panelFlush}>
          <div className={adminStyles.toolbar}>
            <div className={adminStyles.filterGroup}>
              <span style={{ fontSize: 13, fontWeight: 600, color: "var(--wise-text-secondary)" }}>
                {tr("Assigned Students", "Мои студенты")} ({filteredStudents.length})
              </span>
            </div>
            <div className={adminStyles.controlsRight}>
              <div className={adminStyles.searchInputWrap}>
                <Search size={15} />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder={tr("Search assigned students...", "Поиск студентов...")}
                />
              </div>
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className={adminStyles.emptyState}>
              <Users size={26} />
              <h3>{tr("No assigned students found", "Назначенные студенты не найдены")}</h3>
            </div>
          ) : (
            <div className={adminStyles.tableWrap}>
              <table className={adminStyles.table}>
                <thead>
                  <tr>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Assignment Role", "Роль")}</th>
                    <th>{tr("Target & Major", "Цель и специальность")}</th>
                    <th>{tr("Presence", "Присутствие")}</th>
                    <th>{tr("Progress", "Прогресс")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Profile", "Профиль")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((row) => {
                    const s = row.student;
                    return (
                      <tr key={row.assignmentId}>
                        <td>
                          <strong>{s.name}</strong>
                          <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>{s.email}</div>
                        </td>
                        <td>
                          <span
                            className={`${adminStyles.badge} ${
                              row.assignmentRole === "PRIMARY"
                                ? adminStyles.badgeBlue
                                : adminStyles.badgeGray
                            }`}
                          >
                            {row.assignmentRole}
                          </span>
                        </td>
                        <td>{[s.major, s.targetCountry].filter(Boolean).join(" · ") || "—"}</td>
                        <td>
                          <PresenceBadge
                            presence={s.presence}
                            lastSeenAt={s.lastSeenAt}
                            compact
                          />
                        </td>
                        <td>{s.progress}%</td>
                        <td style={{ textAlign: "right" }}>
                          <Link
                            href={`/curator/students/${s.id}`}
                            className={adminStyles.smallButton}
                          >
                            {tr("Open", "Открыть")} <ArrowUpRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB: ACTIVITY */}
      {activeTab === "activity" && (
        <section className={adminStyles.panel}>
          <div className={adminStyles.panelHeader}>
            <div>
              <h2>{tr("My Recent Activity", "Моя последняя активность")}</h2>
            </div>
          </div>
          {activities.length === 0 ? (
            <div className={adminStyles.emptyState}>
              <History size={24} />
              <p>{tr("No activity recorded yet.", "Событий пока нет.")}</p>
            </div>
          ) : (
            <div className={adminStyles.listStack}>
              {activities.map((a) => (
                <div key={a.id} className={adminStyles.listItem}>
                  <div>
                    <strong>{a.description}</strong>
                    <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 3 }}>
                      {a.category} · {a.createdAt ? new Date(a.createdAt).toLocaleString() : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB: RESOURCES */}
      {activeTab === "resources" && <ResourcesWorkspace role="CURATOR" />}

      {/* TAB: SETTINGS */}
      {activeTab === "settings" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <AccountTimezoneCard onSaved={reload} />

          <GoogleCalendarSettings returnPath="/profile/curator" />

          <section className={adminStyles.panel}>
            <div className={adminStyles.panelHeader}>
              <div>
                <h2>{tr("Workspace Preferences", "Настройки интерфейса")}</h2>
                <p>
                  {tr(
                    "Protected administrative fields (capacity, status, email) can only be changed by Admin.",
                    "Административные поля (квота, статус, email) изменяются только администратором.",
                  )}
                </p>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <Languages size={16} /> {tr("Interface Language:", "Язык интерфейса:")}
              </span>
              <button
                type="button"
                className={lang === "en" ? adminStyles.primaryButton : adminStyles.secondaryButton}
                onClick={() => setLang("en")}
              >
                English
              </button>
              <button
                type="button"
                className={lang === "ru" ? adminStyles.primaryButton : adminStyles.secondaryButton}
                onClick={() => setLang("ru")}
              >
                Русский
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Edit Permitted Self-Profile Fields Modal */}
      {showEditModal && (
        <Modal
          title={tr("Edit Curator Profile", "Редактировать профиль куратора")}
          onClose={() => setShowEditModal(false)}
        >
          <form className={adminStyles.formStack} onSubmit={handleSaveProfile}>
            {modalError && <div style={{ color: "var(--wise-danger-text)", fontSize: 13 }}>{modalError}</div>}
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Full Name", "ФИО")}</label>
                <input
                  required
                  value={profileForm.fullName}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, fullName: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Specialization", "Специализация")}</label>
                <input
                  value={profileForm.specialization}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, specialization: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Region", "Регион")}</label>
                <input
                  value={profileForm.region}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, region: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Time Zone", "Часовой пояс")}</label>
                <WiseSelect
                  ariaLabel={tr("Time Zone", "Часовой пояс")}
                  value={profileForm.timezone}
                  onChange={(val) =>
                    setProfileForm((p) => ({ ...p, timezone: val }))
                  }
                  options={getTimezoneOptions([profileForm.timezone], lang)}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Preferred Locale", "Язык")}</label>
                <WiseSelect
                  value={profileForm.locale}
                  onChange={(val) =>
                    setProfileForm((p) => ({ ...p, locale: val }))
                  }
                  options={[
                    { value: "EN", label: "EN" },
                    { value: "RU", label: "RU" },
                    { value: "KY", label: "KY" },
                  ]}
                />
              </div>
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Profile Photo URL", "URL фото профиля")}</label>
              <input
                type="url"
                value={profileForm.photoUrl}
                onChange={(e) => setProfileForm((p) => ({ ...p, photoUrl: e.target.value }))}
                placeholder="https://... or /assets/..."
              />
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Bio", "О себе")}</label>
              <textarea
                rows={3}
                value={profileForm.bio}
                onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
              />
            </div>
            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowEditModal(false)}
              >
                {tr("Cancel", "Отмена")}
              </button>
              <button
                type="submit"
                className={adminStyles.primaryButton}
                disabled={saving}
              >
                {saving ? tr("Saving...", "Сохранение...") : tr("Save Changes", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
