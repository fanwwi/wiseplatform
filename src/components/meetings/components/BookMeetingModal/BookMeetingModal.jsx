"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  Compass,
  Globe,
  RefreshCw,
  UserCheck,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  addDaysToDateKey,
  formatDateKeyFriendly,
  getTodayDateKeyInTimezone,
  getTimezoneOptions,
} from "../../../../lib/timezoneUtils";
import localStyles from "./BookMeetingModal.module.css";

export default function BookMeetingModal({
  open,
  role,
  editingMeeting,
  presetDate,
  presetHostRole,
  presetSlot,
  viewerTimezone,
  onChangeTimezone,
  availabilityInfo,
  curators = [],
  mentors = [],
  students = [],
  onClose,
  onSaved,
}) {
  const { tr, locale } = useLanguage();

  const isAdmin = role === "ADMIN";
  const isMentor = role === "MENTOR";
  const isCurator = role === "CURATOR";
  const isStudent = role === "STUDENT";

  const todayKey = getTodayDateKeyInTimezone(viewerTimezone);
  const initialRole = editingMeeting
    ? editingMeeting.hostRole || "CURATOR"
    : presetSlot?.hostRole ||
      presetHostRole ||
      (isMentor
        ? "MENTOR"
        : isStudent
          ? availabilityInfo?.curator
            ? "CURATOR"
            : availabilityInfo?.mentor
              ? "MENTOR"
              : "CURATOR"
          : "CURATOR");

  const [hostRole, setHostRole] = useState(initialRole);
  const [curatorId, setCuratorId] = useState(() =>
    editingMeeting
      ? editingMeeting.curatorId || ""
      : presetSlot?.hostRole === "CURATOR"
        ? presetSlot.hostId
        : curators[0]?.id || availabilityInfo?.curator?.id || "",
  );
  const [mentorId, setMentorId] = useState(() =>
    editingMeeting
      ? editingMeeting.mentorId || ""
      : presetSlot?.hostRole === "MENTOR"
        ? presetSlot.hostId
        : mentors[0]?.id || availabilityInfo?.mentor?.id || "",
  );
  const [studentId, setStudentId] = useState(() =>
    editingMeeting ? editingMeeting.studentId || "" : students[0]?.id || "",
  );
  const [selectedDate, setSelectedDate] = useState(() =>
    editingMeeting
      ? editingMeeting.localDateKey || todayKey
      : presetSlot?.date || presetDate || addDaysToDateKey(todayKey, 1),
  );
  const [durationMinutes, setDurationMinutes] = useState(() =>
    editingMeeting
      ? String(editingMeeting.durationMinutes || 30)
      : presetSlot?.durationMinutes
        ? String(presetSlot.durationMinutes)
        : "30",
  );
  const [selectedSlot, setSelectedSlot] = useState(() =>
    editingMeeting
      ? {
          startAt: editingMeeting.scheduledStartAt,
          endAt: editingMeeting.scheduledEndAt,
          date: editingMeeting.localDateKey || todayKey,
          startTime: "",
          endTime: "",
          timezone: viewerTimezone,
          isExistingTime: true,
        }
      : presetSlot || null,
  );

  const [title, setTitle] = useState(() => editingMeeting?.title || "");
  const [topic, setTopic] = useState(() => editingMeeting?.topic || "");
  const [meetingUrl, setMeetingUrl] = useState(() => editingMeeting?.meetingUrl || "");
  const [notes, setNotes] = useState(() => editingMeeting?.notes || "");

  const [slotsLoading, setSlotsLoading] = useState(true);
  const [slotsData, setSlotsData] = useState(null);
  const [slotsReloadTick, setSlotsReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  const tzOptions = useMemo(
    () =>
      getTimezoneOptions([
        viewerTimezone,
        availabilityInfo?.curator?.timezone,
        availabilityInfo?.mentor?.timezone,
        slotsData?.host?.timezone,
      ]),
    [
      viewerTimezone,
      availabilityInfo?.curator?.timezone,
      availabilityInfo?.mentor?.timezone,
      slotsData?.host?.timezone,
    ],
  );

  const editingMeetingId = editingMeeting?.id || undefined;
  const assignedCuratorId = availabilityInfo?.curator?.id || undefined;
  const assignedMentorId = availabilityInfo?.mentor?.id || undefined;

  // Fetch genuinely bookable slots from backend single source of truth
  useEffect(() => {
    if (!open || !selectedDate) return;
    if (isAdmin && hostRole === "CURATOR" && !curatorId) return;
    if (isAdmin && hostRole === "MENTOR" && !mentorId) return;

    const controller = new AbortController();
    meetingsApi
      .getAvailableSlots(
        {
          hostRole: isStudent || isAdmin ? hostRole : undefined,
          curatorId:
            isAdmin && hostRole === "CURATOR"
              ? curatorId
              : isStudent && hostRole === "CURATOR"
                ? assignedCuratorId
                : undefined,
          mentorId:
            isAdmin && hostRole === "MENTOR"
              ? mentorId
              : isStudent && hostRole === "MENTOR"
                ? assignedMentorId
                : undefined,
          studentId: !isStudent && studentId ? studentId : undefined,
          date: selectedDate,
          durationMinutes: Number(durationMinutes),
          timezone: viewerTimezone,
          excludeMeetingId: editingMeetingId,
        },
        { signal: controller.signal },
      )
      .then((res) => {
        const targetPayload = isStudent
          ? hostRole === "MENTOR"
            ? res?.mentorSlots || res
            : res?.curatorSlots || res
          : res;
        setSlotsData(targetPayload || null);
        setSelectedSlot((prev) => {
          if (prev?.isExistingTime) return prev;
          if (!prev) return null;
          const match = (targetPayload?.slots || []).find(
            (s) => s.startAt === prev.startAt,
          );
          return match || null;
        });
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setSlotsData(null);
      })
      .finally(() => {
        setSlotsLoading(false);
      });

    return () => controller.abort();
  }, [
    open,
    selectedDate,
    isAdmin,
    isStudent,
    hostRole,
    curatorId,
    mentorId,
    studentId,
    durationMinutes,
    viewerTimezone,
    editingMeetingId,
    assignedCuratorId,
    assignedMentorId,
    slotsReloadTick,
  ]);

  const availableSlots = slotsData?.slots || [];
  const dateInfo = slotsData?.dates?.[0] || null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim()) {
      setModalError(tr("Please enter a meeting title.", "Укажите название встречи."));
      return;
    }
    if (!selectedSlot?.startAt) {
      setModalError(
        tr(
          "Please select an available time slot.",
          "Выберите доступный временной слот.",
        ),
      );
      return;
    }

    setBusy(true);
    setModalError("");
    try {
      if (editingMeeting) {
        const updated = await meetingsApi.update(editingMeeting.id, {
          title,
          topic,
          notes,
          meetingUrl,
          scheduledStartAt: selectedSlot.isExistingTime
            ? undefined
            : selectedSlot.startAt,
          durationMinutes: Number(durationMinutes || 30),
        });
        onSaved(updated, true);
      } else {
        const created = await meetingsApi.create({
          hostRole: isStudent || isAdmin ? hostRole : undefined,
          curatorId:
            isAdmin && hostRole === "CURATOR"
              ? curatorId || undefined
              : isStudent && hostRole === "CURATOR"
                ? availabilityInfo?.curator?.id || undefined
                : undefined,
          mentorId:
            isAdmin && hostRole === "MENTOR"
              ? mentorId || undefined
              : isStudent && hostRole === "MENTOR"
                ? availabilityInfo?.mentor?.id || undefined
                : undefined,
          studentId: !isStudent ? studentId : undefined,
          title,
          topic,
          notes,
          meetingUrl,
          scheduledStartAt: selectedSlot.startAt,
          durationMinutes: Number(durationMinutes || 30),
        });
        onSaved(created, false);
      }
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Unable to save meeting.", "Не удалось сохранить встречу."),
      );
      // Immediately refresh available slots on conflict / validation failure
      if (err?.status === 409 || err?.status === 400) {
        setSelectedSlot(null);
        setSlotsReloadTick((t) => t + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <Modal
      title={
        editingMeeting
          ? tr("Edit / Reschedule Meeting", "Редактировать / Перенести встречу")
          : tr("Schedule a Meeting", "Запланировать встречу")
      }
      subtitle={tr(
        "Only verified available time slots from the live schedule are shown.",
        "Показаны только подтверждённые свободные слоты из актуального расписания.",
      )}
      onClose={onClose}
      maxWidth={640}
    >
      <form className={styles.formStack} onSubmit={handleSubmit}>
        {modalError && (
          <div role="alert" className={localStyles.errorBanner}>
            {modalError}
          </div>
        )}

        {/* Step 1: Select Person */}
        {isStudent && !editingMeeting && (
          <div className={styles.formField}>
            <label>
              {tr("1. Select Person *", "1. Выберите специалиста *")}
            </label>
            <div className={localStyles.rolePickerGrid}>
              <button
                type="button"
                disabled={!availabilityInfo?.curator}
                onClick={() => {
                  setHostRole("CURATOR");
                  setSelectedSlot(null);
                }}
                className={`${localStyles.roleOption} ${
                  hostRole === "CURATOR" ? localStyles.roleOptionCuratorActive : ""
                }`}
              >
                <div className={localStyles.roleOptionTag} style={{ color: "var(--wise-info-text)" }}>
                  <UserCheck size={13} /> {tr("Curator", "Куратор")}
                </div>
                <div className={localStyles.roleOptionName}>
                  {availabilityInfo?.curator?.fullName || tr("Not assigned", "Не назначен")}
                </div>
              </button>

              <button
                type="button"
                disabled={!availabilityInfo?.mentor}
                onClick={() => {
                  setHostRole("MENTOR");
                  setSelectedSlot(null);
                }}
                className={`${localStyles.roleOption} ${
                  hostRole === "MENTOR" ? localStyles.roleOptionMentorActive : ""
                }`}
              >
                <div className={localStyles.roleOptionTag} style={{ color: "var(--wise-mentor-text)" }}>
                  <Compass size={13} /> {tr("Mentor", "Ментор")}
                </div>
                <div className={localStyles.roleOptionName}>
                  {availabilityInfo?.mentor?.fullName || tr("Not assigned", "Не назначен")}
                </div>
              </button>
            </div>
          </div>
        )}

        {isAdmin && !editingMeeting && (
          <>
            <div className={styles.formField}>
              <label>{tr("1. Meeting Host Role *", "1. Роль ведущего *")}</label>
              <div style={{ display: "flex", gap: 8 }}>
                {[
                  { id: "CURATOR", label: tr("Curator", "Куратор") },
                  { id: "MENTOR", label: tr("Mentor", "Ментор") },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={
                      hostRole === opt.id ? styles.primaryButton : styles.secondaryButton
                    }
                    onClick={() => {
                      setHostRole(opt.id);
                      setSelectedSlot(null);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.formGrid}>
              {hostRole === "MENTOR" ? (
                <div className={styles.formField}>
                  <label>{tr("Mentor *", "Ментор *")}</label>
                  <WiseSelect
                    value={mentorId}
                    onChange={(v) => {
                      setMentorId(v);
                      setSelectedSlot(null);
                    }}
                    options={mentors.map((m) => ({ value: m.id, label: m.name }))}
                  />
                </div>
              ) : (
                <div className={styles.formField}>
                  <label>{tr("Curator *", "Куратор *")}</label>
                  <WiseSelect
                    value={curatorId}
                    onChange={(v) => {
                      setCuratorId(v);
                      setSelectedSlot(null);
                    }}
                    options={curators.map((c) => ({ value: c.id, label: c.name }))}
                  />
                </div>
              )}
              <div className={styles.formField}>
                <label>{tr("Student *", "Студент *")}</label>
                <WiseSelect
                  value={studentId}
                  onChange={(v) => {
                    setStudentId(v);
                    setSelectedSlot(null);
                  }}
                  options={students.map((s) => ({ value: s.id, label: s.name }))}
                />
              </div>
            </div>
          </>
        )}

        {(isCurator || isMentor) && !editingMeeting && (
          <div className={styles.formField}>
            <label>{tr("1. Student *", "1. Студент *")}</label>
            <WiseSelect
              value={studentId}
              onChange={(v) => {
                setStudentId(v);
                setSelectedSlot(null);
              }}
              options={students.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
        )}

        {/* Step 2: Date, Duration, Time Zone */}
        <div className={styles.formGrid}>
          <div className={styles.formField}>
            <label>{tr("2. Select Date *", "2. Выберите дату *")}</label>
            <input
              type="date"
              required
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setSelectedSlot(null);
              }}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Duration *", "Длительность *")}</label>
            <WiseSelect
              value={durationMinutes}
              onChange={(v) => {
                setDurationMinutes(v);
                setSelectedSlot(null);
              }}
              options={[
                { value: "15", label: tr("15 min", "15 мин") },
                { value: "30", label: tr("30 min", "30 мин") },
                { value: "45", label: tr("45 min", "45 мин") },
                { value: "60", label: tr("60 min", "60 мин") },
                { value: "90", label: tr("90 min", "90 мин") },
              ]}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Time Zone", "Часовой пояс")}</label>
            <WiseSelect
              value={viewerTimezone}
              onChange={(tz) => onChangeTimezone(tz)}
              options={tzOptions}
            />
          </div>
        </div>

        {/* Step 3: Available Time Slots (Server-Calculated) */}
        <div className={localStyles.slotsBox}>
          <div className={localStyles.slotsHeader}>
            <span className={localStyles.slotsTitle}>
              <Clock size={13} />{" "}
              {tr("3. Select Available Time Slot *", "3. Выберите свободное время *")}
            </span>
            <div className={localStyles.slotsMeta}>
              <span className={localStyles.tzBadge}>
                <Globe size={11} /> {viewerTimezone}
              </span>
              <button
                type="button"
                className={localStyles.refreshIconBtn}
                onClick={() => setSlotsReloadTick((t) => t + 1)}
                title={tr("Refresh slots", "Обновить слоты")}
              >
                <RefreshCw size={12} />
              </button>
            </div>
          </div>

          {editingMeeting && selectedSlot?.isExistingTime && (
            <div className={localStyles.keepTimeNotice}>
              {tr(
                "Keeping current scheduled time unless you pick a new slot below.",
                "Текущее время встречи сохранится, если вы не выберете новый слот ниже.",
              )}
            </div>
          )}

          {slotsLoading ? (
            <div className={localStyles.slotsEmpty}>
              <Calendar size={18} />
              <span>{tr("Checking available slots...", "Проверка доступных слотов...")}</span>
            </div>
          ) : availableSlots.length === 0 ? (
            <div className={localStyles.slotsEmpty}>
              <CalendarOff size={18} />
              <strong>
                {dateInfo?.status === "BLOCKED"
                  ? tr("Selected date unavailable (blocked)", "Выбранная дата заблокирована")
                  : dateInfo?.status === "ALL_BOOKED"
                    ? tr("All slots booked on this date", "Все слоты на эту дату заняты")
                    : slotsData?.emptyReason === "NO_AVAILABILITY_CONFIGURED"
                      ? tr("No availability configured", "Расписание не настроено")
                      : tr("No available slots on this date", "Нет свободных слотов на эту дату")}
              </strong>
              <span>
                {dateInfo?.blockedReason
                  ? dateInfo.blockedReason
                  : tr(
                      "Choose another date or duration to see open slots.",
                      "Выберите другую дату или длительность встречи.",
                    )}
              </span>
            </div>
          ) : (
            <div className={localStyles.slotChipsGrid}>
              {availableSlots.map((slot) => {
                const active = selectedSlot?.startAt === slot.startAt;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    className={`${localStyles.slotChip} ${
                      active ? localStyles.slotChipActive : ""
                    }`}
                    onClick={() => setSelectedSlot(slot)}
                  >
                    <span className={localStyles.slotChipTime}>
                      {slot.startTime}–{slot.endTime}
                    </span>
                    <span className={localStyles.slotChipSub}>
                      {slot.timezone}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {selectedSlot && !selectedSlot.isExistingTime && (
            <div className={localStyles.selectedSummary}>
              <CheckCircle2 size={15} />
              <span>
                {tr("Selected:", "Выбрано:")}{" "}
                <strong>
                  {formatDateKeyFriendly(selectedSlot.date, locale)},{" "}
                  {selectedSlot.startTime}–{selectedSlot.endTime} ({selectedSlot.timezone})
                </strong>
                {selectedSlot.hostTimezone &&
                  selectedSlot.hostTimezone !== selectedSlot.timezone && (
                    <span className={localStyles.hostTzHint}>
                      {" "}
                      · {tr("Host time:", "Время специалиста:")}{" "}
                      {selectedSlot.hostStartTime}–{selectedSlot.hostEndTime} (
                      {selectedSlot.hostTimezone})
                    </span>
                  )}
              </span>
            </div>
          )}
        </div>

        {/* Step 4: Meeting Details */}
        <div className={styles.formField}>
          <label>{tr("4. Meeting Title *", "4. Тема встречи *")}</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr(
              "e.g., Personal Statement Review",
              "Напр., Разбор мотивационного письма",
            )}
          />
        </div>

        <div className={styles.formField}>
          <label>{tr("Discussion Topic / Agenda", "Повестка обсуждения")}</label>
          <textarea
            rows={2}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={tr(
              "Goals, essays, deadlines to review...",
              "Цели, эссе, дедлайны...",
            )}
          />
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formField}>
            <label>{tr("Video Call Link (optional)", "Ссылка на звонок (опц.)")}</label>
            <input
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
              placeholder="https://meet.google.com/..."
            />
          </div>
          <div className={styles.formField}>
            <label>{tr("Notes (optional)", "Заметки (опц.)")}</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
          >
            {tr("Cancel", "Отмена")}
          </button>
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={busy || !selectedSlot?.startAt}
          >
            {busy
              ? tr("Booking...", "Сохранение...")
              : editingMeeting
                ? tr("Save Changes", "Сохранить изменения")
                : tr("Confirm Booking", "Подтвердить запись")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
