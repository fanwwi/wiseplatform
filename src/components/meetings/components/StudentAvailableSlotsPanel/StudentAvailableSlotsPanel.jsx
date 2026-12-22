"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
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
  addDaysToDateKey,
  formatDateKeyFriendly,
  getTodayDateKeyInTimezone,
  getTimezoneOptions,
} from "../../../../lib/timezoneUtils";
import styles from "./StudentAvailableSlotsPanel.module.css";

function renderEmptyStateCopy(emptyReason, selectedDateSummary, hostLabel, tr) {
  if (selectedDateSummary) {
    if (selectedDateSummary.status === "BLOCKED") {
      return {
        title: tr("Selected date unavailable", "Выбранная дата недоступна"),
        desc: selectedDateSummary.blockedReason
          ? tr(
              `Blocked: ${selectedDateSummary.blockedReason}. Please choose another available date.`,
              `Заблокировано: ${selectedDateSummary.blockedReason}. Выберите другую доступную дату.`,
            )
          : tr(
              `${hostLabel} is unavailable on this date. Please choose another date.`,
              `${hostLabel} недоступен в эту дату. Выберите другую дату.`,
            ),
      };
    }
    if (selectedDateSummary.status === "ALL_BOOKED") {
      return {
        title: tr("All slots booked", "Все слоты заняты"),
        desc: tr(
          `All meeting slots with your ${hostLabel.toLowerCase()} on this date are already booked.`,
          `Все слоты на эту дату уже забронированы.`,
        ),
      };
    }
    if (selectedDateSummary.status === "UNAVAILABLE") {
      return {
        title: tr("Selected date unavailable", "Выбранная дата недоступна"),
        desc: tr(
          `No working hours are scheduled for this date. Pick a highlighted date above.`,
          `На эту дату нет рабочих часов. Выберите доступную дату выше.`,
        ),
      };
    }
  }

  switch (emptyReason) {
    case "UNASSIGNED":
      return {
        title: tr(`No ${hostLabel} assigned`, `${hostLabel} не назначен`),
        desc: tr(
          `Once an active ${hostLabel.toLowerCase()} is assigned to your account, their available slots will appear here.`,
          `Когда к вашему аккаунту будет назначен активный ${hostLabel.toLowerCase()}, здесь появятся доступные слоты.`,
        ),
      };
    case "NO_AVAILABILITY_CONFIGURED":
      return {
        title: tr("No availability configured", "Расписание не настроено"),
        desc: tr(
          `Your ${hostLabel.toLowerCase()} has not configured available hours yet.`,
          `Расписание доступности пока не настроено.`,
        ),
      };
    case "DATE_BLOCKED":
      return {
        title: tr("Selected dates unavailable", "Выбранные даты заблокированы"),
        desc: tr(
          "The selected period is blocked or marked as days off. Try the next week.",
          "Выбранный период заблокирован или отмечен как выходные. Попробуйте следующую неделю.",
        ),
      };
    case "ALL_SLOTS_BOOKED":
      return {
        title: tr("All slots booked", "Все слоты заняты"),
        desc: tr(
          "All available times in this period are already booked. Try viewing the next week.",
          "Все доступные слоты в этом периоде уже заняты. Попробуйте посмотреть следующую неделю.",
        ),
      };
    case "HOST_INACTIVE":
      return {
        title: tr("Unavailable", "Недоступно"),
        desc: tr(
          `Your ${hostLabel.toLowerCase()} is currently inactive for bookings.`,
          `${hostLabel} временно недоступен для бронирования.`,
        ),
      };
    default:
      return {
        title: tr("No available slots", "Нет доступных слотов"),
        desc: tr(
          "Try another date range, duration, or check back later.",
          "Попробуйте выбрать другой диапазон дат или длительность встречи.",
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
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [windowStartOffset, setWindowStartOffset] = useState(0); // days from today
  const [selectedDate, setSelectedDate] = useState("ALL");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [curatorSlotsData, setCuratorSlotsData] = useState(null);
  const [mentorSlotsData, setMentorSlotsData] = useState(null);

  const [manualTick, setManualTick] = useState(0);

  const fromDate = useMemo(() => {
    const today = getTodayDateKeyInTimezone(viewerTimezone);
    return addDaysToDateKey(today, windowStartOffset);
  }, [viewerTimezone, windowStartOffset]);

  const toDate = useMemo(() => addDaysToDateKey(fromDate, 13), [fromDate]);

  const tzOptions = useMemo(
    () =>
      getTimezoneOptions([
        viewerTimezone,
        curatorSlotsData?.host?.timezone,
        mentorSlotsData?.host?.timezone,
      ]),
    [viewerTimezone, curatorSlotsData?.host?.timezone, mentorSlotsData?.host?.timezone],
  );

  useEffect(() => {
    const controller = new AbortController();
    meetingsApi
      .getAvailableSlots(
        {
          fromDate,
          toDate,
          durationMinutes: Number(durationMinutes),
          timezone: viewerTimezone,
        },
        { signal: controller.signal },
      )
      .then((res) => {
        setCuratorSlotsData(res?.curatorSlots ?? null);
        setMentorSlotsData(res?.mentorSlots ?? null);
        setError("");
        setSelectedHostRole((prev) => {
          if (prev === "CURATOR" && !res?.curatorSlots?.host && res?.mentorSlots?.host) {
            return "MENTOR";
          }
          if (prev === "MENTOR" && !res?.mentorSlots?.host && res?.curatorSlots?.host) {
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
            : tr("Failed to load available slots.", "Не удалось загрузить свободные слоты."),
        );
      })
      .finally(() => {
        setLoading(false);
      });
    return () => controller.abort();
  }, [fromDate, toDate, durationMinutes, viewerTimezone, reloadKey, manualTick, tr]);

  const activeData =
    selectedHostRole === "MENTOR" ? mentorSlotsData : curatorSlotsData;
  const activeHostLabel =
    selectedHostRole === "MENTOR" ? tr("Mentor", "Ментор") : tr("Curator", "Куратор");

  const dateSummaries = useMemo(() => activeData?.dates || [], [activeData]);
  const allSlots = useMemo(() => activeData?.slots || [], [activeData]);

  const selectedDateSummary = useMemo(() => {
    if (selectedDate === "ALL") return null;
    return dateSummaries.find((d) => d.date === selectedDate) || null;
  }, [dateSummaries, selectedDate]);

  const visibleSlots = useMemo(() => {
    if (selectedDate === "ALL") return allSlots;
    return allSlots.filter((s) => s.date === selectedDate);
  }, [allSlots, selectedDate]);

  const curatorAvailableCount = curatorSlotsData?.slots?.length || 0;
  const mentorAvailableCount = mentorSlotsData?.slots?.length || 0;

  return (
    <section className={styles.wrapper} aria-label={tr("Available Meeting Slots", "Доступные слоты для встреч")}>
      <div className={styles.topHeader}>
        <div>
          <h2 className={styles.heading}>
            {tr("Available Meeting Slots", "Доступные слоты для записи")}
          </h2>
          <p className={styles.subheading}>
            {tr(
              "Choose your Curator or Mentor to view real-time bookable dates and time slots in your time zone.",
              "Выберите куратора или ментора, чтобы увидеть актуальные свободные даты и время в вашем часовом поясе.",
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

          <div className={styles.controlItem}>
            <span className={styles.controlLabel}>
              <Clock size={13} /> {tr("Duration", "Длительность")}
            </span>
            <WiseSelect
              ariaLabel={tr("Meeting duration", "Длительность встречи")}
              value={durationMinutes}
              onChange={(v) => setDurationMinutes(v)}
              options={[
                { value: "15", label: tr("15 min", "15 мин") },
                { value: "30", label: tr("30 min", "30 мин") },
                { value: "45", label: tr("45 min", "45 мин") },
                { value: "60", label: tr("60 min", "60 мин") },
                { value: "90", label: tr("90 min", "90 мин") },
              ]}
              style={{ minWidth: 110 }}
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

      {/* Distinct Curator vs Mentor sections */}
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
              <UserCheck size={13} /> {tr("Available Curator Slots", "Свободные слоты куратора")}
            </span>
            <span className={styles.slotCountBadge}>
              {curatorSlotsData?.host
                ? tr(`${curatorAvailableCount} open`, `${curatorAvailableCount} своб.`)
                : tr("Unassigned", "Не назначен")}
            </span>
          </div>
          <div className={styles.hostName}>
            {curatorSlotsData?.host?.fullName || tr("No Curator assigned yet", "Куратор ещё не назначен")}
          </div>
          <div className={styles.hostMeta}>
            {curatorSlotsData?.host
              ? tr(
                  `Schedule timezone: ${curatorSlotsData.host.timezone}`,
                  `Часовой пояс куратора: ${curatorSlotsData.host.timezone}`,
                )
              : tr("Contact Admin to assign a Primary Curator", "Обратитесь к администратору")}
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
              <Compass size={13} /> {tr("Available Mentor Slots", "Свободные слоты ментора")}
            </span>
            <span className={styles.slotCountBadge}>
              {mentorSlotsData?.host
                ? tr(`${mentorAvailableCount} open`, `${mentorAvailableCount} своб.`)
                : tr("Unassigned", "Не назначен")}
            </span>
          </div>
          <div className={styles.hostName}>
            {mentorSlotsData?.host?.fullName || tr("No Mentor assigned yet", "Ментор ещё не назначен")}
          </div>
          <div className={styles.hostMeta}>
            {mentorSlotsData?.host
              ? tr(
                  `Schedule timezone: ${mentorSlotsData.host.timezone}`,
                  `Часовой пояс ментора: ${mentorSlotsData.host.timezone}`,
                )
              : tr("Assigned Mentors appear here independently", "Назначенный ментор появится здесь")}
          </div>
        </button>
      </div>

      {/* Selected Person's Dates & Bookable Slots */}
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

          <div className={styles.rangeNav}>
            <button
              type="button"
              className={adminStyles.smallButton}
              disabled={windowStartOffset <= 0 || loading}
              onClick={() => {
                setWindowStartOffset((prev) => Math.max(0, prev - 14));
                setSelectedDate("ALL");
              }}
            >
              <ChevronLeft size={14} /> {tr("Prev 2 Weeks", "Пред. 2 нед.")}
            </button>
            <span className={styles.rangeLabel}>
              {formatDateKeyFriendly(fromDate, locale)} – {formatDateKeyFriendly(toDate, locale)}
            </span>
            <button
              type="button"
              className={adminStyles.smallButton}
              disabled={windowStartOffset >= 42 || loading}
              onClick={() => {
                setWindowStartOffset((prev) => prev + 14);
                setSelectedDate("ALL");
              }}
            >
              {tr("Next 2 Weeks", "След. 2 нед.")} <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}

        {activeData?.host && dateSummaries.length > 0 && (
          <div className={styles.dateStrip} role="tablist" aria-label={tr("Select date", "Выберите дату")}>
            <button
              type="button"
              role="tab"
              aria-selected={selectedDate === "ALL"}
              className={`${styles.dateChip} ${
                selectedDate === "ALL" ? styles.dateChipSelected : ""
              }`}
              onClick={() => setSelectedDate("ALL")}
            >
              <span className={styles.dateChipDay}>{tr("All Dates", "Все даты")}</span>
              <span className={styles.dateChipCount}>
                {allSlots.length} {tr("slots", "слот.")}
              </span>
            </button>

            {dateSummaries.map((d) => {
              const isSelected = selectedDate === d.date;
              const isAvail = d.status === "AVAILABLE";
              const isBlocked = d.status === "BLOCKED";
              const isBooked = d.status === "ALL_BOOKED";
              return (
                <button
                  key={d.date}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`${styles.dateChip} ${
                    isSelected ? styles.dateChipSelected : ""
                  } ${!isAvail ? styles.dateChipMuted : ""}`}
                  onClick={() => setSelectedDate(d.date)}
                  title={d.blockedReason || undefined}
                >
                  <span className={styles.dateChipDay}>
                    {formatDateKeyFriendly(d.date, locale)}
                  </span>
                  <span
                    className={`${styles.dateChipCount} ${
                      isAvail
                        ? styles.countAvail
                        : isBlocked
                          ? styles.countBlocked
                          : isBooked
                            ? styles.countBooked
                            : ""
                    }`}
                  >
                    {isAvail
                      ? `${d.availableCount} ${tr("open", "своб.")}`
                      : isBlocked
                        ? tr("Blocked", "Закрыто")
                        : isBooked
                          ? tr("Booked", "Занято")
                          : tr("Off", "Вых.")}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className={styles.emptyBox}>
            <Calendar size={22} />
            <p>{tr("Calculating real-time available slots...", "Загрузка доступных слотов...")}</p>
          </div>
        ) : visibleSlots.length === 0 ? (
          (() => {
            const copy = renderEmptyStateCopy(
              activeData?.emptyReason,
              selectedDateSummary,
              activeHostLabel,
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
            {visibleSlots.slice(0, 60).map((slot) => (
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
                  <Globe size={11} /> {slot.timezone}
                </div>
              </button>
            ))}
          </div>
        )}

        {visibleSlots.length > 60 && (
          <div className={styles.moreNotice}>
            {tr(
              `Showing first 60 of ${visibleSlots.length} available slots. Select a specific date above to narrow results.`,
              `Показаны первые 60 из ${visibleSlots.length} доступных слотов. Выберите конкретную дату выше.`,
            )}
          </div>
        )}
      </div>
    </section>
  );
}
