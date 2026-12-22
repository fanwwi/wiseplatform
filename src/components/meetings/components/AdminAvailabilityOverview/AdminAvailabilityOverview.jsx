"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  Compass,
  Globe,
  RefreshCw,
  Search,
  Settings2,
  UserCheck,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  formatDateKeyFriendly,
  minuteToTimeStr,
} from "../../../../lib/timezoneUtils";
import AvailabilityManager from "../AvailabilityManager/AvailabilityManager";
import localStyles from "./AdminAvailabilityOverview.module.css";

const SHORT_DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_DAYS_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function summarizeWindows(windows = [], locale = "en") {
  const active = windows.filter((w) => w.isActive !== false);
  if (active.length === 0) return null;
  const days = locale === "ru" ? SHORT_DAYS_RU : SHORT_DAYS_EN;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const parts = [];
  for (const dow of order) {
    const dayRows = active
      .filter((w) => w.dayOfWeek === dow)
      .sort((a, b) => a.startMinute - b.startMinute);
    if (dayRows.length === 0) continue;
    const times = dayRows
      .map((r) => `${minuteToTimeStr(r.startMinute)}–${minuteToTimeStr(r.endMinute)}`)
      .join(", ");
    parts.push({ day: days[dow], times });
  }
  return parts;
}

export default function AdminAvailabilityOverview({
  onOpenMeetingById,
  onScheduleChanged,
}) {
  const { tr, locale } = useLanguage();

  const [roleFilter, setRoleFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [overview, setOverview] = useState(null);

  // Selected host to edit in AvailabilityManager: { hostRole, id }
  const [editingTarget, setEditingTarget] = useState(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await meetingsApi.getAdminAvailabilityOverview({
        hostRole: roleFilter,
        search,
      });
      setOverview(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr(
              "Failed to load availability overview.",
              "Не удалось загрузить обзор расписаний.",
            ),
      );
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search, tr]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOverview();
    }, 180);
    return () => clearTimeout(t);
  }, [loadOverview]);

  if (editingTarget) {
    return (
      <AvailabilityManager
        hostRole={editingTarget.hostRole}
        curatorId={editingTarget.hostRole === "CURATOR" ? editingTarget.id : undefined}
        mentorId={editingTarget.hostRole === "MENTOR" ? editingTarget.id : undefined}
        isAdmin
        onBack={() => {
          setEditingTarget(null);
          void loadOverview();
        }}
        onScheduleSaved={() => {
          onScheduleChanged?.();
        }}
        onOpenMeetingById={onOpenMeetingById}
      />
    );
  }

  const renderHostCard = (entry) => {
    const isMentor = entry.host.hostRole === "MENTOR";
    const daySummary = summarizeWindows(entry.windows, locale);
    const blockedList = (entry.exceptions || []).filter(
      (e) => e.type === "BLOCKED_DATE" || e.type === "BLOCKED_RANGE",
    );

    return (
      <div
        key={`${entry.host.hostRole}-${entry.host.id}`}
        className={`${localStyles.hostCard} ${
          entry.hasConflicts ? localStyles.hostCardConflict : ""
        }`}
      >
        <div className={localStyles.hostHead}>
          <div>
            <div className={localStyles.hostTitleRow}>
              <span
                className={`${localStyles.roleBadge} ${
                  isMentor ? localStyles.roleMentor : localStyles.roleCurator
                }`}
              >
                {isMentor ? <Compass size={11} /> : <UserCheck size={11} />}
                {isMentor ? tr("Mentor", "Ментор") : tr("Curator", "Куратор")}
              </span>
              <strong>{entry.host.fullName}</strong>
              {!entry.host.isActive && (
                <span className={localStyles.inactiveBadge}>{entry.host.status}</span>
              )}
            </div>
            <div className={localStyles.hostSub}>
              <span>{entry.host.email}</span>
              <span>·</span>
              <span className={localStyles.inlineIcon}>
                <Globe size={11} /> {entry.config.timezone}
              </span>
            </div>
          </div>

          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() =>
              setEditingTarget({
                hostRole: entry.host.hostRole,
                id: entry.host.id,
              })
            }
          >
            <Settings2 size={14} /> {tr("Edit Schedule", "Настроить")}
          </button>
        </div>

        {/* Weekly Hours */}
        <div className={localStyles.sectionBlock}>
          <div className={localStyles.sectionLabel}>
            {tr("Weekly Availability", "Еженедельные часы")}
            {entry.config.usingDefaultSchedule && (
              <span className={localStyles.defaultTag}>
                {tr("Default", "По умолч.")}
              </span>
            )}
          </div>
          {!daySummary ? (
            <div className={localStyles.mutedText}>
              {tr("No availability configured", "Расписание не настроено")}
            </div>
          ) : (
            <div className={localStyles.hoursWrap}>
              {daySummary.map((item) => (
                <span key={item.day} className={localStyles.hourPill}>
                  <strong>{item.day}:</strong> {item.times}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Blocked Dates & Upcoming Meetings Stats */}
        <div className={localStyles.metaRow}>
          <span className={localStyles.metaStat}>
            <Calendar size={13} />{" "}
            {tr(
              `${entry.upcomingMeetingsCount} upcoming meeting(s)`,
              `${entry.upcomingMeetingsCount} предст. встреч`,
            )}
          </span>
          <span className={localStyles.metaStat}>
            <CalendarOff size={13} />{" "}
            {tr(
              `${entry.blockedDatesCount} blocked date(s)/range(s)`,
              `${entry.blockedDatesCount} блокировок`,
            )}
          </span>
          {entry.config.bufferBeforeMinutes + entry.config.bufferAfterMinutes > 0 && (
            <span className={localStyles.metaStat}>
              {tr(
                `Buffer: ${entry.config.bufferBeforeMinutes}m / ${entry.config.bufferAfterMinutes}m`,
                `Буфер: ${entry.config.bufferBeforeMinutes}м / ${entry.config.bufferAfterMinutes}м`,
              )}
            </span>
          )}
        </div>

        {blockedList.length > 0 && (
          <div className={localStyles.blockedWrap}>
            {blockedList.slice(0, 4).map((b) => (
              <span key={b.id} className={localStyles.blockedChip}>
                {formatDateKeyFriendly(b.date, locale)}
                {b.endDate && b.endDate !== b.date
                  ? `–${formatDateKeyFriendly(b.endDate, locale)}`
                  : ""}
                {b.reason ? `: ${b.reason}` : ""}
              </span>
            ))}
          </div>
        )}

        {/* Conflicts */}
        {entry.hasConflicts && (
          <div className={localStyles.conflictBox}>
            <div className={localStyles.conflictBoxHead}>
              <AlertTriangle size={14} />{" "}
              {tr(
                `${entry.conflicts.length} scheduling conflict(s) detected`,
                `Обнаружено конфликтов: ${entry.conflicts.length}`,
              )}
            </div>
            {entry.conflicts.map((c, idx) => (
              <div key={`${c.meetingId}-${idx}`} className={localStyles.conflictItem}>
                <span>
                  <strong>{c.title}</strong> ({c.studentName}) ·{" "}
                  {formatDateTime(c.scheduledStartAt, locale, entry.config.timezone)} —{" "}
                  {c.reason}
                </span>
                {onOpenMeetingById && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => onOpenMeetingById(c.meetingId)}
                  >
                    {tr("Inspect", "Открыть")}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Upcoming meetings preview */}
        {entry.upcomingMeetings.length > 0 && (
          <div className={localStyles.meetingsPreview}>
            <div className={localStyles.sectionLabel}>
              {tr("Upcoming Meetings", "Ближайшие встречи")}
            </div>
            <div className={localStyles.meetingsList}>
              {entry.upcomingMeetings.slice(0, 3).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={localStyles.meetingMiniBtn}
                  onClick={() => onOpenMeetingById?.(m.id)}
                >
                  <span>
                    <strong>{m.title}</strong> · {m.studentName}
                  </span>
                  <span className={localStyles.meetingMiniTime}>
                    {formatDateTime(m.scheduledStartAt, locale, entry.config.timezone)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={localStyles.root}>
      {/* Summary Strip */}
      {overview?.summary && (
        <div className={localStyles.summaryStrip}>
          <div className={localStyles.summaryCell}>
            <span>{tr("Curator Schedules", "Расписания кураторов")}</span>
            <strong>{overview.summary.totalCurators}</strong>
          </div>
          <div className={localStyles.summaryCell}>
            <span>{tr("Mentor Schedules", "Расписания менторов")}</span>
            <strong>{overview.summary.totalMentors}</strong>
          </div>
          <div className={localStyles.summaryCell}>
            <span>{tr("Scheduling Conflicts", "Конфликты расписания")}</span>
            <strong
              style={{
                color:
                  overview.summary.totalConflicts > 0
                    ? "var(--wise-danger-text)"
                    : "var(--wise-success-text)",
              }}
            >
              {overview.summary.totalConflicts}
            </strong>
          </div>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className={localStyles.toolbar}>
        <div className={localStyles.filterGroup}>
          {[
            { id: "ALL", en: "All Schedules", ru: "Все расписания" },
            { id: "CURATOR", en: "Curators Only", ru: "Только кураторы" },
            { id: "MENTOR", en: "Mentors Only", ru: "Только менторы" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`${localStyles.filterBtn} ${
                roleFilter === opt.id ? localStyles.filterBtnActive : ""
              }`}
              onClick={() => setRoleFilter(opt.id)}
            >
              {tr(opt.en, opt.ru)}
            </button>
          ))}
        </div>

        <div className={localStyles.searchWrap}>
          <Search size={14} className={localStyles.searchIcon} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr("Search curator or mentor...", "Поиск куратора или ментора...")}
          />
          <button
            type="button"
            className={styles.smallButton}
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className={localStyles.errorBanner}>
          {error}
        </div>
      )}

      {loading && !overview ? (
        <div className={styles.emptyState}>
          <Calendar size={26} />
          <h3>{tr("Loading schedules...", "Загрузка расписаний...")}</h3>
        </div>
      ) : (
        <div className={localStyles.sectionsStack}>
          {(roleFilter === "ALL" || roleFilter === "CURATOR") && (
            <section className={localStyles.roleSection}>
              <h3 className={localStyles.roleSectionTitle}>
                <UserCheck size={16} />{" "}
                {tr("Curator Schedules", "Расписания кураторов")} (
                {overview?.curators?.length || 0})
              </h3>
              {(overview?.curators || []).length === 0 ? (
                <div className={localStyles.emptySmall}>
                  {tr("No curator schedules found.", "Расписания кураторов не найдены.")}
                </div>
              ) : (
                <div className={localStyles.cardsGrid}>
                  {overview.curators.map(renderHostCard)}
                </div>
              )}
            </section>
          )}

          {(roleFilter === "ALL" || roleFilter === "MENTOR") && (
            <section className={localStyles.roleSection}>
              <h3 className={localStyles.roleSectionTitle}>
                <Compass size={16} />{" "}
                {tr("Mentor Schedules", "Расписания менторов")} (
                {overview?.mentors?.length || 0})
              </h3>
              {(overview?.mentors || []).length === 0 ? (
                <div className={localStyles.emptySmall}>
                  {tr("No mentor schedules found.", "Расписания менторов не найдены.")}
                </div>
              ) : (
                <div className={localStyles.cardsGrid}>
                  {overview.mentors.map(renderHostCard)}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
