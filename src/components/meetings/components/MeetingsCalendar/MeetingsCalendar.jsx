"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import styles from "./MeetingsCalendar.module.css";

const WEEKDAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_NAMES_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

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
  userTz,
  canBook,
  onPrevMonth,
  onNextMonth,
  onBookDate,
  onSelectMeeting,
}) {
  const { tr, locale } = useLanguage();
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className={styles.wrap}>
      <div className={styles.monthBar}>
        <button type="button" className={adminStyles.smallButton} onClick={onPrevMonth}>
          <ChevronLeft size={14} /> {tr("Prev", "Пред.")}
        </button>
        <strong className={styles.monthTitle}>{monthTitle}</strong>
        <button type="button" className={adminStyles.smallButton} onClick={onNextMonth}>
          {tr("Next", "След.")} <ChevronRight size={14} />
        </button>
      </div>

      <div className={styles.scrollArea}>
        <div className={styles.grid}>
          {(locale === "ru" ? WEEKDAY_NAMES_RU : WEEKDAY_NAMES_EN).map((d) => (
            <div key={d} className={styles.weekday}>
              {d}
            </div>
          ))}

          {calendarDays.map((cell, idx) =>
            !cell ? (
              <div key={`empty-${idx}`} className={styles.emptyCell} />
            ) : (
              <div
                key={cell.iso}
                className={`${styles.dayCell} ${cell.iso === todayIso ? styles.dayCellToday : ""}`}
              >
                <div className={styles.dayHead}>
                  <span className={styles.dayNum}>{cell.day}</span>
                  {canBook && (
                    <button
                      type="button"
                      className={styles.addDayBtn}
                      onClick={() => onBookDate(cell.iso)}
                      title={tr("Book on this day", "Забронировать на этот день")}
                    >
                      +
                    </button>
                  )}
                </div>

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
                    ? tr("[Mentor]", "[Ментор]")
                    : tr("[Curator]", "[Куратор]");

                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`${styles.eventChip} ${chipTone}`}
                      onClick={() => onSelectMeeting(m)}
                      title={`${rolePrefix} ${m.hostName ? `${m.hostName} — ` : ""}${m.title} — ${formatDateTime(m.scheduledStartAt, locale, userTz)}`}
                    >
                      {formatMeetingChipTime(m.scheduledStartAt, userTz)}{" "}
                      {isMentorMeeting ? "M:" : "C:"} {m.title}
                    </button>
                  );
                })}

                {cell.meetings.length > 3 && (
                  <span className={styles.moreCount}>
                    +{cell.meetings.length - 3} {tr("more", "ещё")}
                  </span>
                )}
              </div>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
