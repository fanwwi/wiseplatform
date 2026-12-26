"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { ConfirmDialog, Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  DEFAULT_TIMEZONE,
  formatDateKeyFriendly,
  formatShortTimezoneLabel,
} from "../../../../lib/timezoneUtils";
import localStyles from "./HostSlotsPanel.module.css";

function statusMeta(status, tr) {
  switch (status) {
    case "AVAILABLE":
      return {
        label: tr("Available", "Доступно"),
        cls: localStyles.badgeAvailable,
      };
    case "BOOKED":
      return {
        label: tr("Booked", "Забронировано"),
        cls: localStyles.badgeBooked,
      };
    case "CANCELLED":
      return {
        label: tr("Cancelled", "Отменён"),
        cls: localStyles.badgeCancelled,
      };
    default:
      return {
        label: tr("Expired", "Истёк"),
        cls: localStyles.badgeExpired,
      };
  }
}

export default function HostSlotsPanel({
  authReady = true,
  role = "CURATOR",
  viewerTimezone = DEFAULT_TIMEZONE,
  reloadKey = 0,
  onAddSlot,
  onEditSlot,
  onSlotDeleted,
  onOpenMeetingById,
}) {
  const { tr, locale } = useLanguage();

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState({
    total: 0,
    available: 0,
    booked: 0,
    cancelled: 0,
    expired: 0,
  });
  const [slots, setSlots] = useState([]);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [bookedGuard, setBookedGuard] = useState(null);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const controller = new AbortController();
    meetingsApi
      .listManagedSlots(
        {
          status: statusFilter,
          timezone: viewerTimezone,
        },
        { signal: controller.signal },
      )
      .then((res) => {
        if (!active) return;
        setCounts(
          res?.counts || {
            total: 0,
            available: 0,
            booked: 0,
            cancelled: 0,
            expired: 0,
          },
        );
        setSlots(res?.slots || []);
        setError("");
      })
      .catch((err) => {
        if (!active || err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load time slots.", "Не удалось загрузить слоты."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [authReady, statusFilter, viewerTimezone, reloadKey, tr]);

  const groupedByDate = useMemo(() => {
    const groups = new Map();
    for (const s of slots) {
      const key = s.hostDate || s.date;
      const list = groups.get(key) || [];
      list.push(s);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [slots]);

  function handleClickEdit(slot) {
    if (slot.status === "BOOKED") {
      setBookedGuard({
        slot,
        meeting: slot.meeting,
        message: tr(
          "Booked slots cannot be edited directly. Open the associated meeting to reschedule or cancel it.",
          "Забронированный слот нельзя редактировать напрямую. Откройте встречу для переноса или отмены.",
        ),
      });
      return;
    }
    onEditSlot?.(slot);
  }

  function handleClickDelete(slot) {
    if (slot.status === "BOOKED") {
      setBookedGuard({
        slot,
        meeting: slot.meeting,
        message: tr(
          "Booked slots cannot be deleted directly. Please reschedule or cancel the associated meeting first.",
          "Забронированный слот нельзя удалить напрямую. Сначала перенесите или отмените встречу.",
        ),
      });
      return;
    }
    setDeleteTarget(slot);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    try {
      await meetingsApi.deleteAvailabilitySlot(deleteTarget.id);
      setDeleteTarget(null);
      onSlotDeleted?.();
    } catch (err) {
      setDeleteTarget(null);
      if (err?.status === 409 && err?.code === "SLOT_BOOKED") {
        setBookedGuard({
          slot: err?.details?.slot || deleteTarget,
          meeting: err?.details?.meeting || deleteTarget.meeting,
          message: err.message,
        });
      } else {
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to delete slot.", "Не удалось удалить слот."),
        );
      }
    } finally {
      setDeleting(false);
    }
  }

  const isMentor = role === "MENTOR";

  return (
    <section
      className={localStyles.panel}
      aria-label={tr("My Time Slots", "Мои слоты доступности")}
    >
      <div className={localStyles.header}>
        <div>
          <h2 className={localStyles.title}>
            {isMentor
              ? tr("My Mentor Time Slots", "Мои слоты ментора")
              : tr("My Curator Time Slots", "Мои слоты куратора")}
          </h2>
          <p className={localStyles.subtitle}>
            {tr(
              `${counts.available} available · ${counts.booked} booked`,
              `${counts.available} доступно · ${counts.booked} забронировано`,
            )}
          </p>
        </div>

        <div className={localStyles.filterGroup}>
          {[
            { id: "ALL", en: "All", ru: "Все" },
            { id: "AVAILABLE", en: "Available", ru: "Доступные" },
            { id: "BOOKED", en: "Booked", ru: "Забронированные" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`${localStyles.filterChip} ${
                statusFilter === f.id ? localStyles.filterChipActive : ""
              }`}
              onClick={() => setStatusFilter(f.id)}
            >
              {tr(f.en, f.ru)}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className={localStyles.errorBanner}>
          {error}
        </div>
      )}

      {loading && slots.length === 0 ? (
        <div className={localStyles.emptyBox}>
          <Calendar size={20} />
          <span>{tr("Loading time slots...", "Загрузка слотов...")}</span>
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className={localStyles.emptyBox}>
          <CalendarOff size={22} />
          <strong>
            {counts.total === 0
              ? tr("No time slots added yet", "Слоты ещё не добавлены")
              : tr("No slots in this filter", "Нет слотов в этом фильтре")}
          </strong>
          <span>
            {counts.total === 0
              ? tr(
                  "Click “+ Add Time Slot” above to publish specific dates and times for your students.",
                  "Нажмите «+ Добавить слот» выше, чтобы опубликовать свободные даты и время для студентов.",
                )
              : tr(
                  "Switch filters above to view other slots.",
                  "Выберите другой фильтр выше.",
                )}
          </span>
          {counts.total === 0 && onAddSlot && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={onAddSlot}
              style={{ marginTop: 4 }}
            >
              <Plus size={13} /> {tr("Add Time Slot", "Добавить слот")}
            </button>
          )}
        </div>
      ) : (
        <div className={localStyles.dateGroups}>
          {groupedByDate.map(([dateKey, daySlots]) => (
            <div key={dateKey} className={localStyles.dateGroup}>
              <div className={localStyles.dateHeader}>
                {formatDateKeyFriendly(dateKey, locale)}
              </div>
              <div className={localStyles.rows}>
                {daySlots.map((slot) => {
                  const meta = statusMeta(slot.status, tr);
                  const isBooked = slot.status === "BOOKED";
                  return (
                    <div
                      key={slot.id}
                      className={`${localStyles.slotRow} ${
                        isBooked ? localStyles.slotRowBooked : ""
                      }`}
                    >
                      <div className={localStyles.slotLeft}>
                        <span className={localStyles.timeText}>
                          <Clock size={13} /> {slot.hostStartTime}–{slot.hostEndTime}
                        </span>
                        <span
                          style={{
                            fontSize: 11.5,
                            color: "var(--wise-muted)",
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: "var(--wise-surface)",
                            border: "1px solid var(--wise-border)",
                          }}
                        >
                          {formatShortTimezoneLabel(
                            slot.hostTimezone || viewerTimezone,
                            locale,
                          )}
                        </span>
                        <span className={`${localStyles.statusBadge} ${meta.cls}`}>
                          {slot.status === "AVAILABLE" ? (
                            <CheckCircle2 size={11} />
                          ) : (
                            <CalendarCheck size={11} />
                          )}{" "}
                          {meta.label}
                        </span>
                        {isBooked && slot.meeting && (
                          <span className={localStyles.meetingInline}>
                            {slot.meeting.studentName} —{" "}
                            <strong>{slot.meeting.title}</strong>
                          </span>
                        )}
                      </div>

                      <div className={localStyles.slotActions}>
                        {isBooked && slot.meeting && onOpenMeetingById ? (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => onOpenMeetingById(slot.meeting.id)}
                          >
                            {tr("View Meeting", "Встреча")}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className={styles.smallButton}
                              disabled={slot.status === "EXPIRED"}
                              onClick={() => handleClickEdit(slot)}
                            >
                              <Pencil size={12} /> {tr("Edit", "Изменить")}
                            </button>
                            <button
                              type="button"
                              className={localStyles.deleteBtn}
                              onClick={() => handleClickDelete(slot)}
                              title={tr("Delete slot", "Удалить слот")}
                              aria-label={tr("Delete slot", "Удалить слот")}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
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

      {deleteTarget && (
        <ConfirmDialog
          title={tr("Delete Time Slot?", "Удалить слот?")}
          message={tr(
            `Delete available slot on ${formatDateKeyFriendly(deleteTarget.hostDate || deleteTarget.date, locale)} (${deleteTarget.hostStartTime}–${deleteTarget.hostEndTime})?`,
            `Удалить слот ${formatDateKeyFriendly(deleteTarget.hostDate || deleteTarget.date, locale)} (${deleteTarget.hostStartTime}–${deleteTarget.hostEndTime})?`,
          )}
          confirmLabel={tr("Delete", "Удалить")}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      )}

      {bookedGuard && (
        <Modal
          title={tr("Slot Already Booked", "Слот забронирован")}
          onClose={() => setBookedGuard(null)}
          maxWidth={480}
        >
          <div className={localStyles.guardBody}>
            <div className={localStyles.warningBox}>
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
              <span>{bookedGuard.message}</span>
            </div>
            {bookedGuard.meeting && (
              <div className={localStyles.guardMeta}>
                <strong>{bookedGuard.meeting.title}</strong>
                <div>
                  {bookedGuard.meeting.studentName} ·{" "}
                  {formatDateTime(
                    bookedGuard.meeting.scheduledStartAt,
                    locale,
                    viewerTimezone,
                  )}
                </div>
              </div>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setBookedGuard(null)}
              >
                {tr("Close", "Закрыть")}
              </button>
              {bookedGuard.meeting?.id && onOpenMeetingById && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => {
                    const id = bookedGuard.meeting.id;
                    setBookedGuard(null);
                    onOpenMeetingById(id);
                  }}
                >
                  {tr("Open Meeting", "Открыть встречу")}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
