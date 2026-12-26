"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Lock,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  UserRound,
  Users,
  X,
} from "lucide-react";

import adminStyles from "../../admin/Admin.module.css";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { reportsApi } from "../../../lib/services/reportsApi";
import { RoadmapStatusBadge } from "../../../components/common/RoadmapBadge";
import AccountTimezoneCard from "../../../components/common/AccountTimezoneCard";
import WiseSelect from "../../../components/common/WiseSelect";
import GoogleCalendarSettings from "../../../components/integrations/GoogleCalendarSettings/GoogleCalendarSettings";
import {
  DEFAULT_TIMEZONE,
  formatTimezoneLabel,
  getTimezoneOptions,
  resolveDefaultTimezone,
} from "../../../lib/timezoneUtils";

export default function MentorSelfProfilePage() {
  const { user, isLoading: authLoading, getCurrentUser } = useAuth();
  const { tr, locale } = useLanguage();
  const mentorId = user?.mentorProfileId || null;

  const [mentor, setMentor] = useState(null);
  const [workload, setWorkload] = useState(null);
  const [assignedRows, setAssignedRows] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editForm, setEditForm] = useState({
    fullName: "",
    phone: "",
    specialization: "",
    region: "",
    timezone: DEFAULT_TIMEZONE,
    bio: "",
  });

  const reload = useCallback(() => {
    setLoading(true);
    setReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (authLoading || !mentorId) return;
    let active = true;
    async function load() {
      try {
        const [profile, wl, studentsRes, logs] = await Promise.all([
          mentorsApi.getById(mentorId),
          mentorsApi.getMyWorkload(),
          mentorsApi.getMyStudents({ page: 1, limit: 100 }),
          reportsApi.listActivityLogs({ limit: 25 }).catch(() => []),
        ]);
        if (!active) return;
        setMentor(profile);
        setWorkload(wl);
        setAssignedRows((studentsRes.data || []).filter((r) => r.student));
        setActivities(logs || []);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Could not load mentor profile.", "Не удалось загрузить профиль ментора."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [authLoading, mentorId, reloadTick, tr]);

  function openEdit() {
    if (!mentor) return;
    setEditError("");
    setEditForm({
      fullName: mentor.fullName || "",
      phone: mentor.phone || "",
      specialization: mentor.specialization || "",
      region: mentor.region || "",
      timezone: resolveDefaultTimezone(mentor.timezone),
      bio: mentor.bio || "",
    });
    setShowEditModal(true);
  }

  async function handleSaveSelf(e) {
    e.preventDefault();
    if (!mentorId) return;
    setEditSaving(true);
    setEditError("");
    try {
      // Strictly omit email, capacity, and status (Admin-managed)
      await mentorsApi.update(mentorId, {
        fullName: editForm.fullName,
        phone: editForm.phone,
        specialization: editForm.specialization,
        region: editForm.region,
        timezone: editForm.timezone,
        bio: editForm.bio,
      });
      setShowEditModal(false);
      setNotice(tr("Profile updated successfully.", "Профиль успешно обновлён."));
      await getCurrentUser({ skipAuthRefresh: true }).catch(() => {});
      reload();
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : tr("Could not update profile.", "Не удалось обновить профиль."),
      );
    } finally {
      setEditSaving(false);
    }
  }

  if (loading && !mentor) {
    return (
      <div className={adminStyles.panel}>
        <div className={adminStyles.emptyState}>
          <UserRound size={30} />
          <h3>{tr("Loading mentor profile...", "Загрузка профиля ментора...")}</h3>
        </div>
      </div>
    );
  }

  if (error || !mentor) {
    return (
      <div className={adminStyles.panel}>
        <div className={adminStyles.emptyState}>
          <h3>{tr("Profile unavailable", "Профиль недоступен")}</h3>
          <p>{error}</p>
          <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
            <RefreshCw size={14} /> {tr("Retry", "Повторить")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {notice && (
        <div
          role="status"
          style={{
            padding: "12px 16px",
            borderRadius: 12,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 13.5,
          }}
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Hero */}
      <section className={adminStyles.panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div className={adminStyles.avatarSm} style={{ width: 58, height: 58, fontSize: 20, borderRadius: 14 }}>
              {mentor.initials}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: 22, color: "var(--wise-navy)" }}>
                  {mentor.name}
                </h1>
                <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                  {tr("Mentor", "Ментор")}
                </span>
                <StatusBadge value={mentor.status} />
              </div>
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 6, fontSize: 13, color: "var(--wise-muted)" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Mail size={13} /> {mentor.email}
                </span>
                {mentor.phone && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Phone size={13} /> {mentor.phone}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className={adminStyles.secondaryButton} onClick={reload}>
              <RefreshCw size={14} />
              {tr("Refresh", "Обновить")}
            </button>
            <button type="button" className={adminStyles.primaryButton} onClick={openEdit}>
              <Pencil size={14} />
              {tr("Edit Profile", "Редактировать")}
            </button>
          </div>
        </div>
      </section>

      <div className={adminStyles.twoColGrid}>
        <section className={adminStyles.panel}>
          <div className={adminStyles.panelHeader}>
            <div>
              <h2>{tr("Mentor Details", "Информация о менторе")}</h2>
            </div>
          </div>
          <div className={adminStyles.listStack}>
            <div className={adminStyles.listRow}>
              <span>{tr("Specialization", "Специализация")}</span>
              <strong>{mentor.specialization || "—"}</strong>
            </div>
            <div className={adminStyles.listRow}>
              <span>{tr("Region", "Регион")}</span>
              <strong>{mentor.region || "—"}</strong>
            </div>
            <div className={adminStyles.listRow}>
              <span>{tr("Timezone / Locale", "Часовой пояс / язык")}</span>
              <strong>
                {formatTimezoneLabel(resolveDefaultTimezone(mentor.timezone), locale)} · {mentor.locale}
              </strong>
            </div>
            <div className={adminStyles.listRow}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Lock size={12} /> {tr("Capacity (Admin-managed)", "Квота (управляет Admin)")}
              </span>
              <strong>
                {workload?.activeStudentCount ?? 0} / {mentor.capacity} ({workload?.workloadUtilizationPercent ?? 0}%)
              </strong>
            </div>
            <div className={adminStyles.listRow}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Lock size={12} /> {tr("Account Status (Admin-managed)", "Статус (управляет Admin)")}
              </span>
              <StatusBadge value={mentor.status} />
            </div>
          </div>
          {mentor.bio && (
            <p style={{ marginTop: 14, fontSize: 13.5, color: "var(--wise-text-secondary)", lineHeight: 1.6 }}>
              {mentor.bio}
            </p>
          )}
        </section>

        <section className={adminStyles.panel}>
          <div className={adminStyles.panelHeader}>
            <div>
              <h2>{tr("Assigned Students", "Назначенные студенты")}</h2>
              <p>{tr(`Avg progress: ${workload?.averageStudentProgressPercent ?? 0}%`, `Средний прогресс: ${workload?.averageStudentProgressPercent ?? 0}%`)}</p>
            </div>
            <Link href="/mentor/students" className={adminStyles.smallButton}>
              <Users size={13} /> {tr("View all", "Все")}
            </Link>
          </div>
          {assignedRows.length === 0 ? (
            <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
              {tr("No active students assigned yet.", "Активных назначенных студентов пока нет.")}
            </p>
          ) : (
            <div className={adminStyles.listStack}>
              {assignedRows.map((row) => {
                const s = row.student;
                return (
                  <div key={row.assignmentId} className={adminStyles.listRow}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Link
                          href={`/mentor/students/${s.id}`}
                          style={{ fontWeight: 600, color: "var(--wise-accent-text)", textDecoration: "none" }}
                        >
                          {s.name}
                        </Link>
                        <RoadmapStatusBadge roadmapUrl={s.roadmapUrl} compact />
                      </div>
                      <div style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                        {tr("Progress", "Прогресс")}: {s.progress}%
                      </div>
                    </div>
                    <Link href={`/mentor/students/${s.id}`} className={adminStyles.smallButton}>
                      {tr("Open", "Открыть")} <ArrowUpRight size={12} />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Account Time Zone */}
      <AccountTimezoneCard onSaved={reload} />

      {/* Google Calendar Integration */}
      <GoogleCalendarSettings returnPath="/profile/mentor" />

      {/* Recent Activity */}
      <section className={adminStyles.panel}>
        <div className={adminStyles.panelHeader}>
          <div>
            <h2>
              <Activity size={16} style={{ verticalAlign: "-3px", marginRight: 6 }} />
              {tr("Recent Activity", "Последняя активность")}
            </h2>
          </div>
        </div>
        {activities.length === 0 ? (
          <p style={{ color: "var(--wise-muted)", fontSize: 13.5 }}>
            {tr("No recent activity recorded.", "Последних событий пока нет.")}
          </p>
        ) : (
          <div className={adminStyles.listStack}>
            {activities.slice(0, 12).map((a) => (
              <div key={a.id} className={adminStyles.listRow}>
                <div>
                  <strong style={{ fontSize: 13 }}>{a.description || a.actionDescription}</strong>
                  <div style={{ fontSize: 12, color: "var(--wise-muted)", marginTop: 2 }}>
                    {a.category} · {a.createdAt ? new Date(a.createdAt).toLocaleString() : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showEditModal && (
        <Modal
          title={tr("Edit My Mentor Profile", "Редактировать профиль ментора")}
          subtitle={tr(
            "Email, capacity, and account status are managed by Admin.",
            "Email, квота и статус управляются Администратором.",
          )}
          onClose={() => setShowEditModal(false)}
        >
          <form onSubmit={handleSaveSelf}>
            {editError && (
              <div style={{ marginBottom: 12, padding: 10, borderRadius: 10, background: "var(--wise-danger-bg)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {editError}
              </div>
            )}
            <div className={adminStyles.formField}>
              <label>{tr("Full Name *", "Полное имя *")}</label>
              <input
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
              />
            </div>
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>{tr("Phone", "Телефон")}</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className={adminStyles.formField}>
                <label>{tr("Region", "Регион")}</label>
                <input
                  value={editForm.region}
                  onChange={(e) => setEditForm((p) => ({ ...p, region: e.target.value }))}
                />
              </div>
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Specialization", "Специализация")}</label>
              <input
                value={editForm.specialization}
                onChange={(e) => setEditForm((p) => ({ ...p, specialization: e.target.value }))}
              />
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Time Zone", "Часовой пояс")}</label>
              <WiseSelect
                ariaLabel={tr("Time Zone", "Часовой пояс")}
                value={editForm.timezone}
                onChange={(val) => setEditForm((p) => ({ ...p, timezone: val }))}
                options={getTimezoneOptions([editForm.timezone], locale)}
              />
            </div>
            <div className={adminStyles.formField}>
              <label>{tr("Bio", "О себе")}</label>
              <textarea
                rows={3}
                value={editForm.bio}
                onChange={(e) => setEditForm((p) => ({ ...p, bio: e.target.value }))}
              />
            </div>
            <div className={adminStyles.modalActions}>
              <button type="button" className={adminStyles.secondaryButton} onClick={() => setShowEditModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={adminStyles.primaryButton} disabled={editSaving}>
                {editSaving ? tr("Saving...", "Сохранение...") : tr("Save Changes", "Сохранить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
