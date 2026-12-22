"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarOff,
  CheckCircle2,
  Compass,
  Globe,
  RefreshCw,
  UserCheck,
} from "lucide-react";

import adminStyles from "../../../../app/admin/Admin.module.css";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  formatDateKeyFriendly,
  getTimezoneOptions,
} from "../../../../lib/timezoneUtils";
import styles from "./StudentAvailableSlotsPanel.module.css";

function renderEmptyStateCopy(emptyReason, hostLabel, hostName, tr) {
  switch (emptyReason) {
    case "UNASSIGNED":
      return {
        title: tr(`No ${hostLabel} assigned`, `${hostLabel} не назначен`),
        desc: tr(
          `Once an active ${hostLabel.toLowerCase()} is assigned to your account, their published available slots will appear here.`,
          `Когда к вашему аккаунту будет назначен активный ${hostLabel.toLowerCase()}, здесь появятся опубликованные слоты.`,
        ),
      };
    case "NO_SLOTS_PUBLISHED":
      return {
        title: tr("No available slots published yet", "Свободные слоты ещё не опубликованы"),
        desc: tr(
          `${hostName || hostLabel} has not published any available meeting slots yet. Check back soon or contact them directly.`,
          `${hostName || hostLabel} пока не добавил(а) доступные слоты для встреч. Загляните позже или свяжитесь напрямую.`,
        ),
      };
    case "ALL_SLOTS_BOOKED":
      return {
        title: tr("All published slots are booked", "Все опубликованные слоты заняты"),
        desc: tr(
          `All currently published slots for ${hostName || hostLabel} have been booked.`,
          `Все опубликованные слоты (${hostName || hostLabel}) на данный момент забронированы.`,
        ),
      };
    case "HOST_INACTIVE":
      return {
        title: tr("Unavailable", "Недоступно"),
        desc: tr(
          `${hostName || hostLabel} is currently inactive for bookings.`,
          `${hostName || hostLabel} временно недоступен(а) для бронирования.`,
        ),
      };
    default:
      return {
        title: tr("No available slots", "Нет доступных слотов"),
        desc: tr(
          "No open slots match the current filter.",
          "Нет свободных слотов по текущему фильтру.",
        ),
      };
  }
}

export default function StudentAvailableSlotsPanel({
  viewerTimezone,
  onChangeTimezone,
  reloadKey = 0,
  onSelectSlot,
}) {
  const { tr, locale } = useLanguage();

  const [selectedHostRole, setSelectedHostRole] = useState("CURATOR");
  const [selectedDate, setSelectedDate] = useState("ALL");
  const [manualTick, setManualTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [curatorSlotsData, setCuratorSlotsData] = useState(null);
  const [mentorSlotsData, setMentorSlotsData] = useState(null);

  const tzOptions = useMemo(
    () =>
      getTimezoneOptions([
        viewerTimezone,
        curatorSlotsData?.host?.timezone,
        mentorSlotsData?.host?.timezone,
      ]),
    [
      viewerTimezone,
      curatorSlotsData?.host?.timezone,
      mentorSlotsData?.host?.timezone,
    ],
  );

  useEffect(() => {
    const controller = new AbortController();
    meetingsApi
      .getAvailableSlots(
        { timezone: viewerTimezone },
        { signal: controller.signal },
      )
      .then((res) => {
        setCuratorSlotsData(res?.curatorSlots ?? null);
        setMentorSlotsData(res?.mentorSlots ?? null);
        setError("");
        setSelectedHostRole((prev) => {
          if (
            prev === "CURATOR" &&
            !res?.curatorSlots?.host &&
            res?.mentorSlots?.host
          ) {
            return "MENTOR";
          }
          if (
            prev === "MENTOR" &&
            !res?.mentorSlots?.host &&
            res?.curatorSlots?.host
          ) {
            return "CURATOR";
          }
          return prev;
        });
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : tr(
                "Failed to load available slots.",
                "Не удалось загрузить свободные слоты.",
              ),
        );
      })
      .finally(() => {
        setLoading(false);
      });
    return () => controller.abort();
  }, [viewerTimezone, reloadKey, manualTick, tr]);

  const activeData =
    selectedHostRole === "MENTOR" ? mentorSlotsData : curatorSlotsData;
  const activeHostLabel =
    selectedHostRole === "MENTOR"
      ? tr("Mentor", "Ментор")
      : tr("Curator", "Куратор");

  const dateSummaries = useMemo(() => activeData?.dates || [], [activeData]);
  const allSlots = useMemo(() => activeData?.slots || [], [activeData]);

  const effectiveSelectedDate =
    selectedDate === "ALL" || dateSummaries.some((d) => d.date === selectedDate)
      ? selectedDate
      : "ALL";

  const visibleSlots = useMemo(() => {
    if (effectiveSelectedDate === "ALL") return allSlots;
    return allSlots.filter((s) => s.date === effectiveSelectedDate);
  }, [allSlots, effectiveSelectedDate]);

  const curatorAvailableCount = curatorSlotsData?.slots?.length || 0;
  const mentorAvailableCount = mentorSlotsData?.slots?.length || 0;

  return (
    <section
      className={styles.wrapper}
      aria-label={tr("Available Meeting Slots", "Доступные слоты для встреч")}
    >
      <div className={styles.topHeader}>
        <div>
          <h2 className={styles.heading}>
            {tr("Available Meeting Slots", "Доступные слоты для записи")}
          </h2>
          <p className={styles.subheading}>
            {tr(
              "Select your Curator or Mentor to view the exact dates and times they have published for booking.",
              "Выберите куратора или ментора, чтобы увидеть опубликованные ими даты и время для записи.",
            )}
          </p>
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
              style={{ minWidth: 210 }}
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

      {/* Distinct Available Curator Slots & Available Mentor Slots sections */}
      <div className={styles.hostGrid}>
        <button
          type="button"
          className={`${styles.hostCard} ${styles.hostCardCurator} ${
            selectedHostRole === "CURATOR" ? styles.hostCardActive : ""
          }`}
          onClick={() => {
            setSelectedHostRole("CURATOR");
            setSelectedDate("ALL");
          }}
        >
          <div className={styles.hostCardTop}>
            <span className={`${styles.rolePill} ${styles.rolePillCurator}`}>
              <UserCheck size={13} />{" "}
              {tr("Available Curator Slots", "Свободные слоты куратора")}
            </span>
            <span className={styles.slotCountBadge}>
              {curatorSlotsData?.host
                ? tr(`${curatorAvailableCount} open`, `${curatorAvailableCount} своб.`)
                : tr("Unassigned", "Не назначен")}
            </span>
          </div>
          <div className={styles.hostName}>
            {curatorSlotsData?.host?.fullName ||
              tr("No Curator assigned yet", "Куратор ещё не назначен")}
          </div>
          <div className={styles.hostMeta}>
            {curatorSlotsData?.host
              ? curatorAvailableCount > 0
                ? tr(
                    "Click to view published Curator slots",
                    "Нажмите, чтобы выбрать слот куратора",
                  )
                : tr(
                    "No open slots published yet",
                    "Опубликованных слотов пока нет",
                  )
              : tr(
                  "Contact Admin to assign a Primary Curator",
                  "Обратитесь к администратору",
                )}
          </div>
        </button>

        <button
          type="button"
          className={`${styles.hostCard} ${styles.hostCardMentor} ${
            selectedHostRole === "MENTOR" ? styles.hostCardActive : ""
          }`}
          onClick={() => {
            setSelectedHostRole("MENTOR");
            setSelectedDate("ALL");
          }}
        >
          <div className={styles.hostCardTop}>
            <span className={`${styles.rolePill} ${styles.rolePillMentor}`}>
              <Compass size={13} />{" "}
              {tr("Available Mentor Slots", "Свободные слоты ментора")}
            </span>
            <span className={styles.slotCountBadge}>
              {mentorSlotsData?.host
                ? tr(`${mentorAvailableCount} open`, `${mentorAvailableCount} своб.`)
                : tr("Unassigned", "Не назначен")}
            </span>
          </div>
          <div className={styles.hostName}>
            {mentorSlotsData?.host?.fullName ||
              tr("No Mentor assigned yet", "Ментор ещё не назначен")}
          </div>
          <div className={styles.hostMeta}>
            {mentorSlotsData?.host
              ? mentorAvailableCount > 0
                ? tr(
                    "Click to view published Mentor slots",
                    "Нажмите, чтобы выбрать слот ментора",
                  )
                : tr(
                    "No open slots published yet",
                    "Опубликованных слотов пока нет",
                  )
              : tr(
                  "Assigned Mentors appear here independently",
                  "Назначенный ментор появится здесь",
                )}
          </div>
        </button>
      </div>

      {/* Selected Person's Published Slots */}
      <div className={styles.slotsPanel}>
        <div className={styles.slotsPanelHead}>
          <div className={styles.slotsPanelTitle}>
            <strong>
              {selectedHostRole === "MENTOR"
                ? tr("Available Mentor Slots", "Свободные слоты ментора")
                : tr("Available Curator Slots", "Свободные слоты куратора")}
            </strong>
            {activeData?.host && (
              <span className={styles.activeHostTag}>
                — {activeData.host.fullName}
              </span>
            )}
            <span className={styles.tzTag}>
              <Globe size={12} /> {viewerTimezone}
            </span>
          </div>
        </div>

        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}

        {activeData?.host && dateSummaries.length > 0 && (
          <div
            className={styles.dateStrip}
            role="tablist"
            aria-label={tr("Filter by published date", "Фильтр по дате")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveSelectedDate === "ALL"}
              className={`${styles.dateChip} ${
                effectiveSelectedDate === "ALL" ? styles.dateChipSelected : ""
              }`}
              onClick={() => setSelectedDate("ALL")}
            >
              <span className={styles.dateChipDay}>
                {tr("All Published Dates", "Все даты")}
              </span>
              <span className={styles.dateChipCount}>
                {allSlots.length} {tr("open", "своб.")}
              </span>
            </button>

            {dateSummaries.map((d) => {
              const isSelected = effectiveSelectedDate === d.date;
              return (
                <button
                  key={d.date}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`${styles.dateChip} ${
                    isSelected ? styles.dateChipSelected : ""
                  }`}
                  onClick={() => setSelectedDate(d.date)}
                >
                  <span className={styles.dateChipDay}>
                    {formatDateKeyFriendly(d.date, locale)}
                  </span>
                  <span className={`${styles.dateChipCount} ${styles.countAvail}`}>
                    {d.availableCount} {tr("open", "своб.")}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className={styles.emptyBox}>
            <Calendar size={22} />
            <p>{tr("Loading published available slots...", "Загрузка доступных слотов...")}</p>
          </div>
        ) : visibleSlots.length === 0 ? (
          (() => {
            const copy = renderEmptyStateCopy(
              activeData?.emptyReason,
              activeHostLabel,
              activeData?.host?.fullName,
              tr,
            );
            return (
              <div className={styles.emptyBox}>
                <CalendarOff size={24} />
                <strong>{copy.title}</strong>
                <p>{copy.desc}</p>
              </div>
            );
          })()
        ) : (
          <div className={styles.slotsGrid}>
            {visibleSlots.map((slot) => (
              <button
                key={slot.id}
                type="button"
                className={styles.slotCard}
                onClick={() => onSelectSlot(slot)}
              >
                <div className={styles.slotCardTop}>
                  <span className={styles.slotDate}>
                    {formatDateKeyFriendly(slot.date, locale)}
                  </span>
                  <span className={styles.availBadge}>
                    <CheckCircle2 size={11} /> {tr("Available", "Доступно")}
                  </span>
                </div>
                <div className={styles.slotTime}>
                  {slot.startTime} – {slot.endTime}
                </div>
                <div className={styles.slotTz}>
                  <Globe size={11} /> {slot.timezone} · {slot.durationMinutes}{" "}
                  {tr("min", "мин")}
                </div>
                {slot.description && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: "var(--wise-text-secondary)",
                      marginTop: 2,
                    }}
                  >
                    {slot.description}
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
