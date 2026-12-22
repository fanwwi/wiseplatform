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
  formatDateKeyFriendly,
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

  const [slotsLoading, setSlotsLoading] = useState(true);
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
    if (!open) return;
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
            (s) => s.id === prev.id,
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

  const allAvailableSlots = useMemo(() => slotsData?.slots || [], [slotsData]);
  const visibleSlots = useMemo(() => {
    if (!dateFilter) return allAvailableSlots;
    return allAvailableSlots.filter((s) => s.date === dateFilter);
  }, [allAvailableSlots, dateFilter]);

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
          "Please select a published available slot.",
          "Выберите опубликованный свободный слот.",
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
        const created = await meetingsApi.create({
          slotId: selectedSlot.id,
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
          durationMinutes: Number(selectedSlot.durationMinutes || 30),
        });
        onSaved(created, false);
      }
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : tr("Unable to save meeting.", "Не удалось сохранить встречу."),
      );
      if (err?.status === 409 || err?.status === 400) {
        if (!selectedSlot?.isExistingTime) setSelectedSlot(null);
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
          : tr("Book a Published Slot", "Забронировать встречу")
      }
      subtitle={tr(
        "Only slots explicitly published by the Curator or Mentor can be booked.",
        "Запись возможна только на слоты, явно опубликованные куратором или ментором.",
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

        {/* Step 3: Published Available Slots */}
        <div className={localStyles.slotsBox}>
          <div className={localStyles.slotsHeader}>
            <span className={localStyles.slotsTitle}>
              <Clock size={13} />{" "}
              {tr(
                "3. Select a Published Available Slot *",
                "3. Выберите опубликованный слот *",
              )}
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
                "Keeping current scheduled time unless you pick a different published slot below.",
                "Текущее время встречи сохранится, если вы не выберете другой опубликованный слот ниже.",
              )}
            </div>
          )}

          {slotsLoading ? (
            <div className={localStyles.slotsEmpty}>
              <Calendar size={18} />
              <span>
                {tr("Loading published slots...", "Загрузка опубликованных слотов...")}
              </span>
            </div>
          ) : visibleSlots.length === 0 ? (
            <div className={localStyles.slotsEmpty}>
              <CalendarOff size={18} />
              <strong>
                {dateFilter && allAvailableSlots.length > 0
                  ? tr(
                      "No published slots on this date",
                      "Нет опубликованных слотов на эту дату",
                    )
                  : slotsData?.emptyReason === "ALL_SLOTS_BOOKED"
                    ? tr(
                        "All published slots are booked",
                        "Все опубликованные слоты заняты",
                      )
                    : tr(
                        "No available slots published",
                        "Свободные слоты не опубликованы",
                      )}
              </strong>
              <span>
                {dateFilter && allAvailableSlots.length > 0
                  ? tr(
                      `Clear the date filter to view all ${allAvailableSlots.length} open slot(s).`,
                      `Сбросьте фильтр по дате, чтобы увидеть все ${allAvailableSlots.length} доступных слотов.`,
                    )
                  : tr(
                      "A slot must be manually created and published before a meeting can be booked.",
                      "Для записи специалист должен вручную создать и опубликовать слот.",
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
                      active ? localStyles.slotChipActive : ""
                    }`}
                    style={
                      !isAvail
                        ? {
                            opacity: 0.55,
                            cursor: "not-allowed",
                            background: "var(--wise-neutral-bg)",
                          }
                        : undefined
                    }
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
                    <span className={localStyles.slotChipSub}>
                      {isAvail
                        ? tr("Available", "Доступно")
                        : slot.bookedByMe
                          ? tr("Booked (You)", "Занято вами")
                          : tr("Booked", "Забронировано")}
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
                  {selectedSlot.timezone})
                </strong>
                {selectedSlot.description ? ` · ${selectedSlot.description}` : ""}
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
                : tr("Confirm Meeting", "Подтвердить встречу")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
