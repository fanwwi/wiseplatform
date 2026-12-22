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

import styles from "../../../../app/admin/Admin.module.css";
import { Modal } from "../../../../app/admin/components/AdminUI";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  formatDateKeyFriendly,
  formatDateKeyFull,
  formatShortTimezoneLabel,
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

  // Dedicated streamlined student booking mode when a green slot was clicked directly
  const isDirectStudentSlotBooking =
    isStudent && !editingMeeting && Boolean(presetSlot?.id);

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
  const [dateFilter, setDateFilter] = useState(
    () => presetSlot?.date || presetDate || "",
  );
  const [selectedSlot, setSelectedSlot] = useState(() =>
    editingMeeting
      ? {
          id: null,
          startAt: editingMeeting.scheduledStartAt,
          endAt: editingMeeting.scheduledEndAt,
          date: editingMeeting.localDateKey || "",
          durationMinutes: editingMeeting.durationMinutes || 30,
          timezone: viewerTimezone,
          isExistingTime: true,
        }
      : presetSlot || null,
  );

  const [title, setTitle] = useState(() => editingMeeting?.title || "");
  const [topic, setTopic] = useState(() => editingMeeting?.topic || "");
  const [meetingUrl, setMeetingUrl] = useState(
    () => editingMeeting?.meetingUrl || "",
  );
  const [notes, setNotes] = useState(() => editingMeeting?.notes || "");

  const [slotsLoading, setSlotsLoading] = useState(!isDirectStudentSlotBooking);
  const [slotsData, setSlotsData] = useState(null);
  const [slotsReloadTick, setSlotsReloadTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState("");

  const tzOptions = useMemo(
    () =>
      getTimezoneOptions(
        [
          viewerTimezone,
          availabilityInfo?.curator?.timezone,
          availabilityInfo?.mentor?.timezone,
          slotsData?.host?.timezone,
        ],
        locale,
      ),
    [
      viewerTimezone,
      availabilityInfo?.curator?.timezone,
      availabilityInfo?.mentor?.timezone,
      slotsData?.host?.timezone,
      locale,
    ],
  );

  const editingMeetingId = editingMeeting?.id || undefined;
  const assignedCuratorId = availabilityInfo?.curator?.id || undefined;
  const assignedMentorId = availabilityInfo?.mentor?.id || undefined;

  useEffect(() => {
    if (!open || isDirectStudentSlotBooking) return;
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
            (s) => s.id === prev.id && s.available,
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
    isDirectStudentSlotBooking,
    isAdmin,
    isStudent,
    hostRole,
    curatorId,
    mentorId,
    studentId,
    viewerTimezone,
    editingMeetingId,
    assignedCuratorId,
    assignedMentorId,
    slotsReloadTick,
  ]);

  const allSlots = useMemo(() => slotsData?.slots || [], [slotsData]);
  const visibleSlots = useMemo(() => {
    if (!dateFilter) return allSlots;
    return allSlots.filter((s) => s.date === dateFilter);
  }, [allSlots, dateFilter]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim()) {
      setModalError(
        tr("Please enter a meeting title.", "Укажите название встречи."),
      );
      return;
    }
    if (!selectedSlot) {
      setModalError(
        tr(
          "Please select an available green slot.",
          "Выберите доступный зелёный слот.",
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
          ...(selectedSlot.isExistingTime
            ? {}
            : {
                slotId: selectedSlot.id,
                scheduledStartAt: selectedSlot.startAt,
                durationMinutes: Number(selectedSlot.durationMinutes || 30),
              }),
        });
        onSaved(updated, true);
      } else {
        const effectiveHostRole = selectedSlot.hostRole || hostRole;
        const created = await meetingsApi.create({
          slotId: selectedSlot.id,
          hostRole: isStudent || isAdmin ? effectiveHostRole : undefined,
          curatorId:
            isAdmin && effectiveHostRole === "CURATOR"
              ? curatorId || undefined
              : isStudent && effectiveHostRole === "CURATOR"
                ? selectedSlot.hostId || availabilityInfo?.curator?.id || undefined
                : undefined,
          mentorId:
            isAdmin && effectiveHostRole === "MENTOR"
              ? mentorId || undefined
              : isStudent && effectiveHostRole === "MENTOR"
                ? selectedSlot.hostId || availabilityInfo?.mentor?.id || undefined
                : undefined,
          studentId: !isStudent ? studentId : undefined,
          title,
          topic,
          notes: isDirectStudentSlotBooking ? undefined : notes,
          meetingUrl: isDirectStudentSlotBooking ? undefined : meetingUrl,
          scheduledStartAt: selectedSlot.startAt,
          durationMinutes: Number(selectedSlot.durationMinutes || 30),
        });
        onSaved(created, false);
      }
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Unable to book meeting.", "Не удалось забронировать встречу."),
      );
      if (err?.status === 409 || err?.status === 400) {
        if (!selectedSlot?.isExistingTime && !isDirectStudentSlotBooking) {
          setSelectedSlot(null);
        }
        setSlotsReloadTick((t) => t + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  // =========================================================================
  // STREAMLINED STUDENT BOOKING MODAL (AUTO-POPULATED READ-ONLY SLOT DETAILS)
  // =========================================================================
  if (isDirectStudentSlotBooking && selectedSlot) {
    const slotIsMentor = selectedSlot.hostRole === "MENTOR";
    const personRoleLabel = slotIsMentor
      ? tr("Mentor", "Ментор")
      : tr("Curator", "Куратор");
    const personName =
      selectedSlot.hostName ||
      (slotIsMentor
        ? availabilityInfo?.mentor?.fullName
        : availabilityInfo?.curator?.fullName) ||
      personRoleLabel;
    const displayTz = selectedSlot.timezone || viewerTimezone;

    return (
      <Modal
        title={tr("Book a Meeting", "Забронировать встречу")}
        subtitle={tr(
          "Your selected time slot details are pre-filled below. Enter a title and description to confirm.",
          "Детали выбранного слота заполнены автоматически. Укажите тему и описание для подтверждения.",
        )}
        onClose={onClose}
        maxWidth={540}
      >
        <form className={styles.formStack} onSubmit={handleSubmit}>
          {modalError && (
            <div role="alert" className={localStyles.errorBanner}>
              {modalError}
            </div>
          )}

          {/* Read-only auto-populated slot details */}
          <div className={localStyles.readonlySlotCard}>
            <div className={localStyles.readonlySlotHead}>
              <span className={localStyles.readonlyRoleBadge}>
                {slotIsMentor ? <Compass size={13} /> : <UserCheck size={13} />}
                {personRoleLabel}: {personName}
              </span>
              <span className={localStyles.readonlyAvailTag}>
                <CheckCircle2 size={11} /> {tr("Available", "Доступно")}
              </span>
            </div>

            <div className={localStyles.readonlyGrid}>
              <div className={localStyles.readonlyField}>
                <span>{tr("Date", "Дата")}</span>
                <strong>{formatDateKeyFull(selectedSlot.date, locale)}</strong>
              </div>
              <div className={localStyles.readonlyField}>
                <span>{tr("Start – End Time", "Время начала – окончания")}</span>
                <strong>
                  {selectedSlot.startTime} – {selectedSlot.endTime}
                </strong>
              </div>
              <div className={localStyles.readonlyField}>
                <span>{tr("Time Zone", "Часовой пояс")}</span>
                <strong>{formatShortTimezoneLabel(displayTz, locale)}</strong>
              </div>
            </div>
          </div>

          <div className={styles.formField}>
            <label>{tr("Meeting Title *", "Тема встречи *")}</label>
            <input
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr(
                "e.g., Personal Statement Review",
                "Напр., Разбор мотивационного письма",
              )}
            />
          </div>

          <div className={styles.formField}>
            <label>{tr("Description", "Описание")}</label>
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={tr(
                "What would you like to discuss during this meeting?",
                "Что бы вы хотели обсудить на этой встрече?",
              )}
            />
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
              disabled={busy || !title.trim()}
            >
              {busy
                ? tr("Booking...", "Бронирование...")
                : tr("Book a Meeting", "Забронировать встречу")}
            </button>
          </div>
        </form>
      </Modal>
    );
  }

  // =========================================================================
  // FULL BOOKING / RESCHEDULING MODAL (STAFF / ADMIN / MANUAL SLOT SELECTION)
  // =========================================================================
  return (
    <Modal
      title={
        editingMeeting
          ? tr("Edit / Reschedule Meeting", "Редактировать / Перенести встречу")
          : tr("Book a Meeting", "Забронировать встречу")
      }
      subtitle={tr(
        "Green slots are Available to book; red slots are already Booked.",
        "Зелёные слоты доступны для записи; красные уже забронированы.",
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
                  setDateFilter("");
                }}
                className={`${localStyles.roleOption} ${
                  hostRole === "CURATOR"
                    ? localStyles.roleOptionCuratorActive
                    : ""
                }`}
              >
                <div
                  className={localStyles.roleOptionTag}
                  style={{ color: "var(--wise-info-text)" }}
                >
                  <UserCheck size={13} /> {tr("Curator", "Куратор")}
                </div>
                <div className={localStyles.roleOptionName}>
                  {availabilityInfo?.curator?.fullName ||
                    tr("Not assigned", "Не назначен")}
                </div>
              </button>

              <button
                type="button"
                disabled={!availabilityInfo?.mentor}
                onClick={() => {
                  setHostRole("MENTOR");
                  setSelectedSlot(null);
                  setDateFilter("");
                }}
                className={`${localStyles.roleOption} ${
                  hostRole === "MENTOR"
                    ? localStyles.roleOptionMentorActive
                    : ""
                }`}
              >
                <div
                  className={localStyles.roleOptionTag}
                  style={{ color: "var(--wise-mentor-text)" }}
                >
                  <Compass size={13} /> {tr("Mentor", "Ментор")}
                </div>
                <div className={localStyles.roleOptionName}>
                  {availabilityInfo?.mentor?.fullName ||
                    tr("Not assigned", "Не назначен")}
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
                      hostRole === opt.id
                        ? styles.primaryButton
                        : styles.secondaryButton
                    }
                    onClick={() => {
                      setHostRole(opt.id);
                      setSelectedSlot(null);
                      setDateFilter("");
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

        {/* Step 2: Optional Date Filter & Time Zone */}
        <div className={styles.formGrid}>
          <div className={styles.formField}>
            <label>
              {tr("2. Filter by Date (optional)", "2. Фильтр по дате (опц.)")}
            </label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                style={{ flex: 1 }}
              />
              {dateFilter && (
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => setDateFilter("")}
                >
                  {tr("All", "Все")}
                </button>
              )}
            </div>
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

        {/* Step 3: Published Slots (Green Available / Red Booked) */}
        <div className={localStyles.slotsBox}>
          <div className={localStyles.slotsHeader}>
            <span className={localStyles.slotsTitle}>
              <Clock size={13} />{" "}
              {tr("3. Select an Available Slot *", "3. Выберите свободный слот *")}
            </span>
            <div className={localStyles.slotsMeta}>
              <span className={localStyles.tzBadge}>
                <Globe size={11} />{" "}
                {formatShortTimezoneLabel(viewerTimezone, locale)}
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
                "Keeping current scheduled time unless you pick a different available slot below.",
                "Текущее время встречи сохранится, если вы не выберете другой свободный слот ниже.",
              )}
            </div>
          )}

          {slotsLoading ? (
            <div className={localStyles.slotsEmpty}>
              <Calendar size={18} />
              <span>
                {tr(
                  "Loading published slots...",
                  "Загрузка опубликованных слотов...",
                )}
              </span>
            </div>
          ) : visibleSlots.length === 0 ? (
            <div className={localStyles.slotsEmpty}>
              <CalendarOff size={18} />
              <strong>
                {dateFilter && allSlots.length > 0
                  ? tr(
                      "No published slots on this date",
                      "Нет опубликованных слотов на эту дату",
                    )
                  : tr(
                      "No published slots yet",
                      "Слоты ещё не опубликованы",
                    )}
              </strong>
              <span>
                {dateFilter && allSlots.length > 0
                  ? tr(
                      `Clear the date filter to view all ${allSlots.length} slot(s).`,
                      `Сбросьте фильтр по дате, чтобы увидеть все ${allSlots.length} слот(ов).`,
                    )
                  : tr(
                      "A Curator or Mentor must publish a time slot before booking.",
                      "Куратор или ментор должен сначала опубликовать слот.",
                    )}
              </span>
            </div>
          ) : (
            <div className={localStyles.slotChipsGrid}>
              {visibleSlots.map((slot) => {
                const isAvail = Boolean(slot.available);
                const active = isAvail && selectedSlot?.id === slot.id;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={!isAvail}
                    className={`${localStyles.slotChip} ${
                      isAvail
                        ? active
                          ? localStyles.slotChipActive
                          : localStyles.slotChipAvailable
                        : localStyles.slotChipBooked
                    }`}
                    onClick={() => {
                      if (isAvail) setSelectedSlot(slot);
                    }}
                  >
                    <span className={localStyles.slotChipSub}>
                      {formatDateKeyFriendly(slot.date, locale)}
                    </span>
                    <span className={localStyles.slotChipTime}>
                      {slot.startTime}–{slot.endTime}
                    </span>
                    <span className={localStyles.slotChipStatus}>
                      {isAvail ? (
                        <>
                          <CheckCircle2 size={10} /> {tr("Available", "Доступно")}
                        </>
                      ) : (
                        <>
                          <Lock size={10} /> {tr("Booked", "Занято")}
                        </>
                      )}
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
                  {selectedSlot.startTime}–{selectedSlot.endTime} (
                  {formatShortTimezoneLabel(selectedSlot.timezone, locale)})
                </strong>
              </span>
            </div>
          )}
        </div>

        {/* Step 4: Meeting Title & Description */}
        <div className={styles.formField}>
          <label>{tr("Meeting Title *", "Тема встречи *")}</label>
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
          <label>{tr("Description", "Описание")}</label>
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

        {!isStudent && (
          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>
                {tr("Video Call Link (optional)", "Ссылка на звонок (опц.)")}
              </label>
              <input
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Notes (optional)", "Заметки (опц.)")}</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
        )}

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
            disabled={busy || !selectedSlot}
          >
            {busy
              ? tr("Booking...", "Сохранение...")
              : editingMeeting
                ? tr("Save Changes", "Сохранить изменения")
                : tr("Book a Meeting", "Забронировать встречу")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
