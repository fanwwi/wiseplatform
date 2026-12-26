"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calendar,
  CalendarCheck,
  CheckCircle2,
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
import { formatDateKeyFriendly } from "../../../../lib/timezoneUtils";
import AvailabilityManager from "../AvailabilityManager/AvailabilityManager";
import localStyles from "./AdminAvailabilityOverview.module.css";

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

  const [editingTarget, setEditingTarget] = useState(null);

  const reqIdRef = useRef(0);

  const loadOverview = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError("");
    try {
      const res = await meetingsApi.getAdminAvailabilityOverview({
        hostRole: roleFilter,
        search,
      });
      if (reqIdRef.current !== reqId) return;
      setOverview(res);
    } catch (err) {
      if (reqIdRef.current !== reqId) return;
      setError(
        err instanceof Error
          ? err.message
          : tr(
              "Failed to load availability overview.",
              "Не удалось загрузить обзор расписаний.",
            ),
      );
    } finally {
      if (reqIdRef.current === reqId) setLoading(false);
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
        curatorId={
          editingTarget.hostRole === "CURATOR" ? editingTarget.id : undefined
        }
        mentorId={
          editingTarget.hostRole === "MENTOR" ? editingTarget.id : undefined
        }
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

    return (
      <div
        key={`${entry.host.hostRole}-${entry.host.id}`}
        className={localStyles.hostCard}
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
                <span className={localStyles.inactiveBadge}>
                  {entry.host.status}
                </span>
              )}
            </div>
            <div className={localStyles.hostSub}>
              <span>{entry.host.email}</span>
              <span>·</span>
              <span className={localStyles.inlineIcon}>
                <Globe size={11} /> {entry.host.timezone}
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
            <Settings2 size={14} /> {tr("Manage Slots", "Слоты")}
          </button>
        </div>

        {/* Manual Slot Counts */}
        <div className={localStyles.metaRow}>
          <span className={localStyles.metaStat}>
            <CheckCircle2 size={13} style={{ color: "var(--wise-success-text)" }} />{" "}
            {tr(
              `${entry.counts.available} available slot(s)`,
              `${entry.counts.available} своб. слот.`,
            )}
          </span>
          <span className={localStyles.metaStat}>
            <CalendarCheck size={13} style={{ color: "var(--wise-info-text)" }} />{" "}
            {tr(
              `${entry.counts.booked} booked`,
              `${entry.counts.booked} заброн.`,
            )}
          </span>
          <span className={localStyles.metaStat}>
            <Calendar size={13} />{" "}
            {tr(
              `${entry.upcomingMeetingsCount} upcoming meeting(s)`,
              `${entry.upcomingMeetingsCount} предст. встреч`,
            )}
          </span>
        </div>

        {/* Upcoming Published Manual Slots */}
        <div className={localStyles.sectionBlock}>
          <div className={localStyles.sectionLabel}>
            {tr("Published Upcoming Slots", "Опубликованные слоты")}
          </div>
          {(entry.upcomingSlots || []).length === 0 ? (
            <div className={localStyles.mutedText}>
              {tr("No slots published", "Слоты не опубликованы")}
            </div>
          ) : (
            <div className={localStyles.hoursWrap}>
              {entry.upcomingSlots.slice(0, 6).map((s) => (
                <span
                  key={s.id}
                  className={localStyles.hourPill}
                  style={
                    s.status === "BOOKED"
                      ? {
                          background: "var(--wise-info-bg)",
                          borderColor: "var(--wise-info-border)",
                          color: "var(--wise-info-text)",
                        }
                      : undefined
                  }
                >
                  <strong>{formatDateKeyFriendly(s.hostDate || s.date, locale)}</strong>{" "}
                  {s.hostStartTime}–{s.hostEndTime}
                  {s.status === "BOOKED" ? ` (${tr("Booked", "Занят")})` : ""}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Meetings Preview */}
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
                    {formatDateTime(m.scheduledStartAt, locale, entry.host.timezone)}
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
      {overview?.summary && (
        <div className={localStyles.summaryStrip}>
          <div className={localStyles.summaryCell}>
            <span>{tr("Curators", "Кураторы")}</span>
            <strong>{overview.summary.totalCurators}</strong>
          </div>
          <div className={localStyles.summaryCell}>
            <span>{tr("Mentors", "Менторы")}</span>
            <strong>{overview.summary.totalMentors}</strong>
          </div>
          <div className={localStyles.summaryCell}>
            <span>{tr("Open Published Slots", "Свободные слоты")}</span>
            <strong style={{ color: "var(--wise-success-text)" }}>
              {overview.summary.totalAvailableSlots}
            </strong>
          </div>
          <div className={localStyles.summaryCell}>
            <span>{tr("Booked Slots", "Забронированные")}</span>
            <strong style={{ color: "var(--wise-info-text)" }}>
              {overview.summary.totalBookedSlots}
            </strong>
          </div>
        </div>
      )}

      <div className={localStyles.toolbar}>
        <div className={localStyles.filterGroup}>
          {[
            { id: "ALL", en: "All", ru: "Все" },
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
            placeholder={tr(
              "Search curator or mentor...",
              "Поиск куратора или ментора...",
            )}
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
          <h3>{tr("Loading manual slot schedules...", "Загрузка расписаний...")}</h3>
        </div>
      ) : (
        <div className={localStyles.sectionsStack}>
          {(roleFilter === "ALL" || roleFilter === "CURATOR") && (
            <section className={localStyles.roleSection}>
              <h3 className={localStyles.roleSectionTitle}>
                <UserCheck size={16} />{" "}
                {tr("Curator Availability Slots", "Слоты кураторов")} (
                {overview?.curators?.length || 0})
              </h3>
              {(overview?.curators || []).length === 0 ? (
                <div className={localStyles.emptySmall}>
                  {tr("No curators found.", "Кураторы не найдены.")}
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
                {tr("Mentor Availability Slots", "Слоты менторов")} (
                {overview?.mentors?.length || 0})
              </h3>
              {(overview?.mentors || []).length === 0 ? (
                <div className={localStyles.emptySmall}>
                  {tr("No mentors found.", "Менторы не найдены.")}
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
