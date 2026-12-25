"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import styles from "./MeetingsCalendar.module.css";

const WEEKDAY_NAMES_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_NAMES_RU = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function formatMeetingChipTime(iso, tz) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: tz || undefined,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function MeetingsCalendar({
  monthTitle,
  calendarDays,
  todayIso,
  selectedDateIso,
  userTz,
  canBook,
  onPrevMonth,
  onNextMonth,
  onToday,
  onSelectDate,
  onBookDate,
  onSelectMeeting,
}) {
  const { tr, locale } = useLanguage();
  const effectiveTodayIso = todayIso || new Date().toISOString().slice(0, 10);

  return (
    <div className={styles.wrap}>
      <div className={styles.monthBar}>
        <div className={styles.monthLeft}>
          <strong className={styles.monthTitle}>{monthTitle}</strong>
          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={`${styles.legendDot} ${styles.dotCurator}`} />
              {tr("Curator", "Куратор")}
            </span>
            <span className={styles.legendItem}>
              <span className={`${styles.legendDot} ${styles.dotMentor}`} />
              {tr("Mentor", "Ментор")}
            </span>
            <span className={styles.legendItem}>
              <span className={`${styles.legendDot} ${styles.dotCompleted}`} />
              {tr("Done", "Проведена")}
            </span>
          </div>
        </div>

        <div className={styles.navGroup}>
          <button
            type="button"
            className={styles.navIconBtn}
            onClick={onPrevMonth}
            aria-label={tr("Previous month", "Предыдущий месяц")}
          >
            <ChevronLeft size={16} />
          </button>
          {onToday && (
            <button
              type="button"
              className={styles.todayBtn}
              onClick={onToday}
            >
              {tr("Today", "Сегодня")}
            </button>
          )}
          <button
            type="button"
            className={styles.navIconBtn}
            onClick={onNextMonth}
            aria-label={tr("Next month", "Следующий месяц")}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className={styles.scrollArea}>
        <div className={styles.grid}>
          {(locale === "ru" ? WEEKDAY_NAMES_RU : WEEKDAY_NAMES_EN).map(
            (d, idx) => (
              <div
                key={d}
                className={`${styles.weekday} ${
                  idx >= 5 ? styles.weekdayWeekend : ""
                }`}
              >
                {d}
              </div>
            ),
          )}

          {calendarDays.map((cell, idx) => {
            const isWeekend = idx % 7 >= 5;
            if (!cell) {
              return (
                <div
                  key={`empty-${idx}`}
                  className={`${styles.emptyCell} ${
                    isWeekend ? styles.emptyCellWeekend : ""
                  }`}
                />
              );
            }

            const isToday = cell.iso === effectiveTodayIso;
            const isSelected = selectedDateIso === cell.iso;

            return (
              <div
                key={cell.iso}
                role="button"
                tabIndex={0}
                onClick={() => onSelectDate?.(cell.iso)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectDate?.(cell.iso);
                  }
                }}
                className={`${styles.dayCell} ${
                  isWeekend ? styles.dayCellWeekend : ""
                } ${isToday ? styles.dayCellToday : ""} ${
                  isSelected ? styles.dayCellSelected : ""
                }`}
              >
                <div className={styles.dayHead}>
                  <span
                    className={`${styles.dayNum} ${
                      isToday ? styles.dayNumToday : ""
                    }`}
                  >
                    {cell.day}
                  </span>
                  {canBook && (
                    <button
                      type="button"
                      className={styles.addDayBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        onBookDate(cell.iso);
                      }}
                      title={tr("Book on this day", "Запланировать на этот день")}
                      aria-label={tr(
                        `Book meeting on ${cell.iso}`,
                        `Запланировать встречу на ${cell.iso}`,
                      )}
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>

                <div className={styles.eventsStack}>
                  {cell.meetings.slice(0, 3).map((m) => {
                    const isMentorMeeting = m.hostRole === "MENTOR";
                    const chipTone =
                      m.rawStatus === "CANCELLED"
                        ? styles.chipCancelled
                        : m.rawStatus === "COMPLETED"
                          ? styles.chipCompleted
                          : m.rawStatus === "RESCHEDULED"
                            ? styles.chipRescheduled
                            : isMentorMeeting
                              ? styles.chipMentorScheduled
                              : styles.chipScheduled;

                    const rolePrefix = isMentorMeeting
                      ? tr("Mentor", "Ментор")
                      : tr("Curator", "Куратор");

                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`${styles.eventChip} ${chipTone}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMeeting(m);
                        }}
                        title={`${rolePrefix}${m.hostName ? ` (${m.hostName})` : ""}: ${m.title} — ${formatDateTime(m.scheduledStartAt, locale, userTz)}`}
                      >
                        <span className={styles.chipTime}>
                          {formatMeetingChipTime(m.scheduledStartAt, userTz)}
                        </span>
                        <span className={styles.chipTitle}>{m.title}</span>
                      </button>
                    );
                  })}

                  {cell.meetings.length > 3 && (
                    <button
                      type="button"
                      className={styles.moreCount}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDate?.(cell.iso);
                      }}
                    >
                      +{cell.meetings.length - 3} {tr("more", "ещё")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
