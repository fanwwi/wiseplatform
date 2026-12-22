"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  Compass,
  Globe,
  Lock,
  RefreshCw,
  UserCheck,
} from "lucide-react";

import adminStyles from "../../../../app/admin/Admin.module.css";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  formatDateKeyFriendly,
  formatShortTimezoneLabel,
  getTimezoneOptions,
} from "../../../../lib/timezoneUtils";
import styles from "./StudentAvailableSlotsPanel.module.css";

function renderEmptyCopy(emptyReason, hostLabel, hostName, tr) {
  if (emptyReason === "UNASSIGNED") {
    return {
      title: tr(`No ${hostLabel} assigned`, `${hostLabel} не назначен`),
      desc: tr(
        `Once an active ${hostLabel.toLowerCase()} is assigned to your account, their published time slots will appear here.`,
        `Когда к вашему аккаунту будет назначен активный ${hostLabel.toLowerCase()}, здесь появятся опубликованные слоты.`,
      ),
    };
  }
  if (emptyReason === "HOST_INACTIVE") {
    return {
      title: tr("Currently unavailable", "Временно недоступно"),
      desc: tr(
        `${hostName || hostLabel} is currently inactive for bookings.`,
        `${hostName || hostLabel} временно недоступен(а) для записи.`,
      ),
    };
  }
  return {
    title: tr("No time slots published yet", "Слоты ещё не опубликованы"),
    desc: tr(
      `${hostName || hostLabel} has not published any meeting slots yet.`,
      `${hostName || hostLabel} пока не добавил(а) слоты для встреч.`,
    ),
  };
}

function SlotScheduleColumn({
  roleType,
  data,
  loading,
  loadError,
  viewerTimezone,
  locale,
  tr,
  onBookSlot,
  onRetry,
}) {
  const isMentor = roleType === "MENTOR";
  const roleLabel = isMentor ? tr("Mentor", "Ментор") : tr("Curator", "Куратор");
  const allSlots = useMemo(() => data?.slots || [], [data]);
  const availCount =
    data?.availableCount ?? allSlots.filter((s) => s.available).length;
  const bookedCount =
    data?.bookedCount ?? allSlots.filter((s) => !s.available).length;

  const groupedByDate = useMemo(() => {
    const map = new Map();
    for (const s of allSlots) {
      const list = map.get(s.date) || [];
      list.push(s);
      map.set(s.date, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [allSlots]);

  return (
    <div
      className={`${styles.scheduleCard} ${
        isMentor ? styles.scheduleCardMentor : styles.scheduleCardCurator
      }`}
    >
      <div className={styles.scheduleCardHead}>
        <div>
          <span
            className={`${styles.rolePill} ${
              isMentor ? styles.rolePillMentor : styles.rolePillCurator
            }`}
          >
            {isMentor ? <Compass size={13} /> : <UserCheck size={13} />}
            {roleLabel}
          </span>
          <h3 className={styles.hostName}>
            {data?.host?.fullName ||
              (loading && !data
                ? tr("Loading...", "Загрузка...")
                : loadError && !data
                  ? tr("Unable to load schedule", "Не удалось загрузить расписание")
                  : isMentor
                    ? tr("No Mentor assigned", "Ментор не назначен")
                    : tr("No Curator assigned", "Куратор не назначен"))}
          </h3>
        </div>

        {data?.host && (
          <div className={styles.countsWrap}>
            <span className={styles.countPillAvail}>
              {availCount} {tr("Available", "Своб.")}
            </span>
            <span className={styles.countPillBooked}>
              {bookedCount} {tr("Booked", "Занято")}
            </span>
          </div>
        )}
      </div>

      {loading && !data ? (
        <div className={styles.emptyBox}>
          <Calendar size={20} />
          <p>{tr("Loading published slots...", "Загрузка слотов...")}</p>
        </div>
      ) : loadError && !data ? (
        <div className={styles.emptyBox}>
          <CalendarOff size={22} />
          <strong>
            {tr("Unable to load published slots", "Не удалось загрузить слоты")}
          </strong>
          <p>{loadError}</p>
          {onRetry && (
            <button
              type="button"
              className={adminStyles.smallButton}
              onClick={onRetry}
              style={{ marginTop: 6 }}
            >
              <RefreshCw size={12} /> {tr("Retry", "Повторить")}
            </button>
          )}
        </div>
      ) : !data?.host || groupedByDate.length === 0 ? (
        (() => {
          const copy = renderEmptyCopy(
            data?.emptyReason ||
              (data?.host ? "NO_SLOTS_PUBLISHED" : "UNASSIGNED"),
            roleLabel,
            data?.host?.fullName,
            tr,
          );
          return (
            <div className={styles.emptyBox}>
              <CalendarOff size={22} />
              <strong>{copy.title}</strong>
              <p>{copy.desc}</p>
            </div>
          );
        })()
      ) : (
        <div className={styles.dateGroups}>
          {groupedByDate.map(([dateKey, daySlots]) => (
            <div key={dateKey} className={styles.dateGroup}>
              <div className={styles.dateGroupTitle}>
                {formatDateKeyFriendly(dateKey, locale)}
              </div>

              <div className={styles.slotRows}>
                {daySlots.map((slot) => {
                  const isAvailable = Boolean(slot.available);
                  const slotHostName = slot.hostName || data.host.fullName;

                  return (
                    <div
                      key={slot.id}
                      data-slot-status={isAvailable ? "AVAILABLE" : "BOOKED"}
                      className={`${styles.slotLine} ${
                        isAvailable
                          ? styles.slotLineAvailable
                          : styles.slotLineBooked
                      }`}
                    >
                      <div className={styles.slotLineInfo}>
                        <div className={styles.slotLinePrimary}>
                          <span className={styles.slotLineTime}>
                            <Clock size={13} /> {slot.startTime}–{slot.endTime}
                          </span>

                          {isAvailable ? (
                            <span className={styles.availBadge}>
                              <CheckCircle2 size={11} />{" "}
                              {tr("Available", "Доступно")}
                            </span>
                          ) : slot.conflictWithOwnMeeting ? (
                            <span className={styles.bookedBadge}>
                              <Lock size={11} />{" "}
                              {tr("Busy (Your Meeting)", "У вас другая встреча")}
                            </span>
                          ) : (
                            <span className={styles.bookedBadge}>
                              <Lock size={11} />{" "}
                              {slot.bookedByMe
                                ? tr("Booked (You)", "Забронировано вами")
                                : tr("Booked", "Забронировано")}
                            </span>
                          )}
                        </div>

                        <div className={styles.slotLineMeta}>
                          <span>
                            {roleLabel}: <strong>{slotHostName}</strong>
                          </span>
                          <span>·</span>
                          <span className={styles.slotTzInline}>
                            <Globe size={11} />{" "}
                            {formatShortTimezoneLabel(
                              slot.timezone || viewerTimezone,
                              locale,
                            )}
                          </span>
                        </div>
                      </div>

                      <div className={styles.slotLineAction}>
                        {isAvailable ? (
                          <button
                            type="button"
                            className={styles.bookBtn}
                            onClick={() => onBookSlot(slot)}
                          >
                            {tr("Book", "Записаться")}
                          </button>
                        ) : (
                          <span
                            className={styles.occupiedLabel}
                            aria-disabled="true"
                          >
                            {tr("Booked", "Занято")}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function StudentAvailableSlotsPanel({
  authReady = true,
  viewerTimezone,
  onChangeTimezone,
  reloadKey = 0,
  onAvailabilityLoaded,
  onSelectSlot,
}) {
  const { tr, locale } = useLanguage();

  const [manualTick, setManualTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [curatorSlotsData, setCuratorSlotsData] = useState(null);
  const [mentorSlotsData, setMentorSlotsData] = useState(null);

  const tzOptions = useMemo(
    () =>
      getTimezoneOptions(
        [
          viewerTimezone,
          curatorSlotsData?.host?.timezone,
          mentorSlotsData?.host?.timezone,
        ],
        locale,
      ),
    [
      viewerTimezone,
      curatorSlotsData?.host?.timezone,
      mentorSlotsData?.host?.timezone,
      locale,
    ],
  );

  // Sync when returning to tab so another student's booking never stays stale green
  useEffect(() => {
    const onFocus = () => setManualTick((t) => t + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const controller = new AbortController();
    meetingsApi
      .getAvailableSlots(
        { timezone: viewerTimezone },
        { signal: controller.signal },
      )
      .then((res) => {
        if (!active) return;
        const cSlots = res?.curatorSlots ?? null;
        const mSlots = res?.mentorSlots ?? null;
        setCuratorSlotsData(cSlots);
        setMentorSlotsData(mSlots);
        setError("");
        onAvailabilityLoaded?.({
          activeHostRole: cSlots?.host
            ? "CURATOR"
            : mSlots?.host
              ? "MENTOR"
              : null,
          curator: cSlots?.host ?? null,
          mentor: mSlots?.host ?? null,
          curatorSlots: cSlots?.slots ?? [],
          mentorSlots: mSlots?.slots ?? [],
          slots: res?.slots ?? [],
        });
      })
      .catch((err) => {
        if (!active || err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : tr(
                "Failed to load published slots.",
                "Не удалось загрузить расписание слотов.",
              ),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [authReady, viewerTimezone, reloadKey, manualTick, onAvailabilityLoaded, tr]);

  return (
    <section
      className={styles.wrapper}
      aria-label={tr("Curator & Mentor Time Slots", "Слоты куратора и ментора")}
    >
      <div className={styles.topHeader}>
        <div>
          <h2 className={styles.heading}>
            {tr("Curator & Mentor Time Slots", "Слоты куратора и ментора")}
          </h2>
          <p className={styles.subheading}>
            {tr(
              "Select any green Available slot to book a meeting. Red slots are already booked.",
              "Выберите любой зелёный свободный слот для записи. Красные слоты уже забронированы.",
            )}
          </p>
          <div className={styles.legendRow}>
            <span className={styles.legendItem}>
              <span className={styles.dotGreen} />{" "}
              {tr("Available (Bookable)", "Доступно (можно записаться)")}
            </span>
            <span className={styles.legendItem}>
              <span className={styles.dotRed} />{" "}
              {tr("Booked (Unavailable)", "Забронировано (занято)")}
            </span>
          </div>
        </div>

        <div className={styles.controlsRow}>
          <div className={styles.controlItem}>
            <span className={styles.controlLabel}>
              <Globe size={13} /> {tr("Time Zone", "Часовой пояс")}
            </span>
            <WiseSelect
              ariaLabel={tr("Display time zone", "Часовой пояс отображения")}
              value={viewerTimezone}
              onChange={onChangeTimezone}
              options={tzOptions}
              style={{ minWidth: 230 }}
            />
          </div>

          <button
            type="button"
            className={adminStyles.smallButton}
            onClick={() => {
              setLoading(true);
              setManualTick((t) => t + 1);
            }}
            disabled={loading}
            style={{ alignSelf: "flex-end", height: 36 }}
          >
            <RefreshCw size={13} /> {tr("Refresh", "Обновить")}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className={styles.errorBox}>
          {error}
        </div>
      )}

      {/* Clearly separated Curator and Mentor schedules */}
      <div className={styles.schedulesGrid}>
        <SlotScheduleColumn
          roleType="CURATOR"
          data={curatorSlotsData}
          loading={loading}
          loadError={error}
          viewerTimezone={viewerTimezone}
          locale={locale}
          tr={tr}
          onBookSlot={onSelectSlot}
          onRetry={() => {
            setLoading(true);
            setManualTick((t) => t + 1);
          }}
        />

        <SlotScheduleColumn
          roleType="MENTOR"
          data={mentorSlotsData}
          loading={loading}
          loadError={error}
          viewerTimezone={viewerTimezone}
          locale={locale}
          tr={tr}
          onBookSlot={onSelectSlot}
          onRetry={() => {
            setLoading(true);
            setManualTick((t) => t + 1);
          }}
        />
      </div>
    </section>
  );
}
