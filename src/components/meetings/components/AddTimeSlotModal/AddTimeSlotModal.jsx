"use client";

import { useState } from "react";

import styles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  addDaysToDateKey,
  getTodayDateKeyInTimezone,
} from "../../../../lib/timezoneUtils";

export default function AddTimeSlotModal({
  open,
  editingSlot = null,
  hostRole,
  curatorId,
  mentorId,
  isAdmin = false,
  timezone = "UTC",
  onClose,
  onSaved,
  onBookedConflict,
}) {
  const { tr } = useLanguage();

  const defaultDate = editingSlot
    ? editingSlot.hostDate || editingSlot.date
    : addDaysToDateKey(getTodayDateKeyInTimezone(timezone), 1);

  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState(
    editingSlot ? editingSlot.hostStartTime || editingSlot.startTime : "10:00",
  );
  const [endTime, setEndTime] = useState(
    editingSlot ? editingSlot.hostEndTime || editingSlot.endTime : "11:00",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (!date || !startTime || !endTime) {
      setError(
        tr(
          "Date, Start Time, and End Time are required.",
          "Укажите дату, время начала и время окончания.",
        ),
      );
      return;
    }
    if (endTime <= startTime) {
      setError(
        tr(
          "End Time must be later than Start Time.",
          "Время окончания должно быть позже времени начала.",
        ),
      );
      return;
    }

    setBusy(true);
    try {
      let saved;
      if (editingSlot) {
        saved = await meetingsApi.updateAvailabilitySlot(editingSlot.id, {
          date,
          startTime,
          endTime,
          timezone: editingSlot.hostTimezone || timezone,
        });
      } else {
        saved = await meetingsApi.createAvailabilitySlot({
          hostRole: isAdmin ? hostRole : undefined,
          curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
          mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
          date,
          startTime,
          endTime,
          timezone,
        });
      }
      onSaved?.(saved, Boolean(editingSlot));
    } catch (err) {
      if (err?.status === 409 && err?.code === "SLOT_BOOKED") {
        onBookedConflict?.({
          slot: err?.details?.slot || editingSlot,
          meeting: err?.details?.meeting || editingSlot?.meeting,
          message: err.message,
        });
      } else {
        setError(
          err instanceof Error
            ? err.message
            : tr("Unable to save time slot.", "Не удалось сохранить слот."),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={
        editingSlot
          ? tr("Edit Time Slot", "Редактировать слот")
          : tr("Add Time Slot", "Добавить слот")
      }
      onClose={onClose}
      maxWidth={440}
    >
      <form className={styles.formStack} onSubmit={handleSubmit}>
        {error && (
          <div
            role="alert"
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--wise-danger-bg)",
              border: "1px solid var(--wise-danger-border)",
              color: "var(--wise-danger-text)",
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        <div className={styles.formField}>
          <label>{tr("Date *", "Дата *")}</label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formField}>
            <label>{tr("Start Time *", "Время начала *")}</label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("End Time *", "Время окончания *")}</label>
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
            disabled={busy}
          >
            {tr("Cancel", "Отмена")}
          </button>
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={busy}
          >
            {busy
              ? tr("Saving...", "Сохранение...")
              : tr("Save Slot", "Сохранить слот")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
