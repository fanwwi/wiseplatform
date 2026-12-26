"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarCheck,
  CalendarOff,
  CheckCircle2,
  Clock,
  Compass,
  Globe,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
} from "lucide-react";

import styles from "../../../../app/admin/Admin.module.css";
import { ConfirmDialog, Modal } from "../../../../app/admin/components/AdminUI";
import WiseSelect from "../../../common/WiseSelect";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { formatDateTime } from "../../../../lib/formatters";
import { meetingsApi } from "../../../../lib/services/meetingsApi";
import {
  DEFAULT_TIMEZONE,
  addDaysToDateKey,
  formatDateKeyFriendly,
  formatShortTimezoneLabel,
  getTodayDateKeyInTimezone,
  getTimezoneOptions,
  resolveDefaultTimezone,
} from "../../../../lib/timezoneUtils";
import MonthlyAvailabilityPanel from "../MonthlyAvailabilityPanel/MonthlyAvailabilityPanel";
import localStyles from "./AvailabilityManager.module.css";

function getStatusMeta(status, tr) {
  switch (status) {
    case "AVAILABLE":
      return {
        label: tr("Available", "Доступно"),
        cls: localStyles.statusAvailable,
      };
    case "BOOKED":
      return {
        label: tr("Booked", "Забронировано"),
        cls: localStyles.statusBooked,
      };
    case "CANCELLED":
      return {
        label: tr("Cancelled", "Отменён"),
        cls: localStyles.statusCancelled,
      };
    case "EXPIRED":
      return {
        label: tr("Expired", "Истёк"),
        cls: localStyles.statusExpired,
      };
    default:
      return { label: status, cls: localStyles.statusExpired };
  }
}

export default function AvailabilityManager({
  hostRole = "CURATOR",
  curatorId,
  mentorId,
  isAdmin = false,
  onBack,
  onScheduleSaved,
  onOpenMeetingById,
}) {
  const { tr, lang } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [hostInfo, setHostInfo] = useState(null);
  const [viewerTimezone, setViewerTimezone] = useState(DEFAULT_TIMEZONE);
  const [counts, setCounts] = useState({
    total: 0,
    available: 0,
    booked: 0,
    cancelled: 0,
    expired: 0,
  });
  const [slots, setSlots] = useState([]);

  // Sub-tab: "monthly" (Monthly Availability calendar & weekly generator) | "list" (Individual slots list)
  const [availabilityTab, setAvailabilityTab] = useState("monthly");

  // Filters
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [includePast, setIncludePast] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Add / Edit Slot Modal
  const [showSlotModal, setShowSlotModal] = useState(false);
  const [editingSlot, setEditingSlot] = useState(null);
  const [slotModalError, setSlotModalError] = useState("");
  const [slotForm, setSlotForm] = useState({
    date: addDaysToDateKey(getTodayDateKeyInTimezone(DEFAULT_TIMEZONE), 1),
    startTime: "10:00",
    endTime: "11:00",
    durationMinutes: "",
    timezone: DEFAULT_TIMEZONE,
    description: "",
  });

  // Delete confirmation for unbooked slots
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Booked slot protection modal (cannot silently edit or delete booked slots)
  const [bookedGuard, setBookedGuard] = useState(null);

  const tzOptions = useMemo(
    () => getTimezoneOptions([slotForm.timezone], lang),
    [slotForm.timezone, lang],
  );

  const triggerReload = useCallback(() => {
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    let active = true;
    meetingsApi
      .listManagedSlots({
        hostRole: isAdmin ? hostRole : undefined,
        curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
        mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
        status: statusFilter,
        date: dateFilter || undefined,
        includePast,
      })
      .then((res) => {
        if (!active) return;
        setHostInfo(res?.host || null);
        setViewerTimezone(
          resolveDefaultTimezone(res?.viewerTimezone || res?.host?.timezone),
        );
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
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr(
                "Failed to load availability slots.",
                "Не удалось загрузить слоты доступности.",
              ),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    isAdmin,
    hostRole,
    curatorId,
    mentorId,
    statusFilter,
    dateFilter,
    includePast,
    reloadTick,
    tr,
  ]);

  function openAddSlotModal(presetDate) {
    const defaultTz = resolveDefaultTimezone(
      hostInfo?.timezone || viewerTimezone,
    );
    const defaultDate =
      presetDate ||
      dateFilter ||
      addDaysToDateKey(getTodayDateKeyInTimezone(defaultTz), 1);
    setEditingSlot(null);
    setSlotModalError("");
    setSlotForm({
      date: defaultDate,
      startTime: "10:00",
      endTime: "11:00",
      durationMinutes: "",
      timezone: defaultTz,
      description: "",
    });
    setShowSlotModal(true);
  }

  function openEditSlotModal(slot) {
    if (slot.status === "BOOKED") {
      setBookedGuard({
        action: "edit",
        slot,
        meeting: slot.meeting,
        message: tr(
          "This slot is already booked by a student. To modify this time, please reschedule or cancel the associated meeting.",
          "Этот слот уже забронирован студентом. Чтобы изменить время, перенесите или отмените связанную встречу.",
        ),
      });
      return;
    }
    setEditingSlot(slot);
    setSlotModalError("");
    setSlotForm({
      date: slot.hostDate || slot.date,
      startTime: slot.hostStartTime || slot.startTime,
      endTime: slot.hostEndTime || slot.endTime,
      durationMinutes: String(slot.durationMinutes || ""),
      timezone: resolveDefaultTimezone(slot.hostTimezone || slot.timezone),
      description: slot.description || "",
    });
    setShowSlotModal(true);
  }

  function requestDeleteSlot(slot) {
    if (slot.status === "BOOKED") {
      setBookedGuard({
        action: "delete",
        slot,
        meeting: slot.meeting,
        message: tr(
          "Booked slots cannot be deleted directly. Please reschedule or cancel the associated meeting first.",
          "Забронированный слот нельзя удалить напрямую. Сначала перенесите или отмените связанную встречу.",
        ),
      });
      return;
    }
    setDeleteTarget(slot);
  }

  async function handleSaveSlot(e) {
    e.preventDefault();
    setSlotModalError("");

    if (!slotForm.date || !slotForm.startTime || !slotForm.endTime) {
      setSlotModalError(
        tr(
          "Date, start time, and end time are required.",
          "Укажите дату, время начала и время окончания.",
        ),
      );
      return;
    }
    if (slotForm.endTime <= slotForm.startTime) {
      setSlotModalError(
        tr(
          "End time must be later than start time.",
          "Время окончания должно быть позже времени начала.",
        ),
      );
      return;
    }

    setBusy(true);
    try {
      if (editingSlot) {
        await meetingsApi.updateAvailabilitySlot(editingSlot.id, {
          date: slotForm.date,
          startTime: slotForm.startTime,
          endTime: slotForm.endTime,
          durationMinutes: slotForm.durationMinutes
            ? Number(slotForm.durationMinutes)
            : undefined,
          timezone: slotForm.timezone,
          description: slotForm.description,
        });
        setNotice(tr("Availability slot updated.", "Слот доступности обновлён."));
      } else {
        await meetingsApi.createAvailabilitySlot({
          hostRole: isAdmin ? hostRole : undefined,
          curatorId: isAdmin && hostRole === "CURATOR" ? curatorId : undefined,
          mentorId: isAdmin && hostRole === "MENTOR" ? mentorId : undefined,
          date: slotForm.date,
          startTime: slotForm.startTime,
          endTime: slotForm.endTime,
          durationMinutes: slotForm.durationMinutes
            ? Number(slotForm.durationMinutes)
            : undefined,
          timezone: slotForm.timezone,
          description: slotForm.description,
        });
        setNotice(
          tr(
            "Available slot published! Students can now see and book this time.",
            "Слот опубликован! Студенты теперь видят это время и могут записаться.",
          ),
        );
      }
      setShowSlotModal(false);
      triggerReload();
      onScheduleSaved?.();
    } catch (err) {
      if (err?.status === 409 && err?.code === "SLOT_BOOKED") {
        setShowSlotModal(false);
        setBookedGuard({
          action: "edit",
          slot: err?.details?.slot || editingSlot,
          meeting: err?.details?.meeting || editingSlot?.meeting,
          message: err.message,
        });
      } else {
        setSlotModalError(
          err instanceof Error
            ? err.message
            : tr("Failed to save slot.", "Не удалось сохранить слот."),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    setError("");
    try {
      await meetingsApi.deleteAvailabilitySlot(deleteTarget.id);
      setDeleteTarget(null);
      setNotice(tr("Availability slot deleted.", "Слот доступности удалён."));
      triggerReload();
      onScheduleSaved?.();
    } catch (err) {
      setDeleteTarget(null);
      if (err?.status === 409 && err?.code === "SLOT_BOOKED") {
        setBookedGuard({
          action: "delete",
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
      setBusy(false);
    }
  }

  if (loading && !hostInfo) {
    return (
      <div className={styles.emptyState}>
        <Calendar size={26} />
        <h3>{tr("Loading manual availability slots...", "Загрузка слотов доступности...")}</h3>
      </div>
    );
  }

  const isMentorHost = hostRole === "MENTOR";

  return (
    <div className={localStyles.root}>
      {/* Top Header */}
      <div className={localStyles.topBar}>
        <div className={localStyles.topLeft}>
          {onBack && (
            <button
              type="button"
              className={styles.smallButton}
              onClick={onBack}
            >
              <ArrowLeft size={14} /> {tr("All Schedules", "Все расписания")}
            </button>
          )}
          <div>
            <div className={localStyles.titleRow}>
              <span
                className={`${localStyles.roleBadge} ${
                  isMentorHost
                    ? localStyles.roleBadgeMentor
                    : localStyles.roleBadgeCurator
                }`}
              >
                {isMentorHost ? <Compass size={12} /> : <UserCheck size={12} />}
                {isMentorHost
                  ? tr("Mentor Availability", "Доступность ментора")
                  : tr("Curator Availability", "Доступность куратора")}
              </span>
              <h2 className={localStyles.title}>
                {hostInfo?.fullName ||
                  (isMentorHost
                    ? tr("My Mentor Slots", "Мои слоты ментора")
                    : tr("My Curator Slots", "Мои слоты куратора"))}
              </h2>
            </div>
            <p className={localStyles.subtitle}>
              {tr(
                "Publish individual available time slots manually. Students can book ONLY the exact dates and times you add here.",
                "Добавляйте доступные слоты вручную. Студенты смогут записаться ТОЛЬКО на опубликованные вами даты и время.",
              )}
            </p>
          </div>
        </div>

        <div className={localStyles.headerBtns}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={triggerReload}
            disabled={loading}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => openAddSlotModal()}
          >
            <Plus size={15} /> {tr("Add Available Slot", "Добавить слот")}
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className={localStyles.noticeBanner}>
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className={localStyles.errorBanner}>
          {error}
        </div>
      )}

      {/* Status Summary Strip */}
      <div className={localStyles.kpiStrip}>
        <div className={localStyles.kpiBox}>
          <span>{tr("Available", "Доступно")}</span>
          <strong style={{ color: "var(--wise-success-text)" }}>
            {counts.available}
          </strong>
        </div>
        <div className={localStyles.kpiBox}>
          <span>{tr("Booked", "Забронировано")}</span>
          <strong style={{ color: "var(--wise-info-text)" }}>
            {counts.booked}
          </strong>
        </div>
        <div className={localStyles.kpiBox}>
          <span>{tr("Expired", "Истекшие")}</span>
          <strong style={{ color: "var(--wise-muted)" }}>
            {counts.expired}
          </strong>
        </div>
        <div className={localStyles.kpiBox}>
          <span>{tr("Total Published", "Всего слотов")}</span>
          <strong>{counts.total}</strong>
        </div>
      </div>

      {/* Mode Switcher: Monthly Availability vs Individual Slots List */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`${styles.filterPill} ${
            availabilityTab === "monthly" ? styles.filterPillActive : ""
          }`}
          onClick={() => setAvailabilityTab("monthly")}
        >
          <Calendar size={14} /> {tr("Monthly Availability", "Ежемесячная доступность")}
        </button>
        <button
          type="button"
          className={`${styles.filterPill} ${
            availabilityTab === "list" ? styles.filterPillActive : ""
          }`}
          onClick={() => setAvailabilityTab("list")}
        >
          <Clock size={14} /> {tr("Individual Slots List", "Список отдельных слотов")}
        </button>
      </div>

      {availabilityTab === "monthly" ? (
        <MonthlyAvailabilityPanel
          key={`${hostRole}-${curatorId || ""}-${mentorId || ""}`}
          hostRole={hostRole}
          curatorId={curatorId}
          mentorId={mentorId}
          isAdmin={isAdmin}
          hostTimezone={resolveDefaultTimezone(
            hostInfo?.timezone || viewerTimezone,
          )}
          reloadKey={reloadTick}
          onAddSlotForDate={(dateKey) => openAddSlotModal(dateKey)}
          onEditSlot={(slot) => openEditSlotModal(slot)}
          onDeleteSlot={(slot) => requestDeleteSlot(slot)}
          onOpenMeetingById={onOpenMeetingById}
          onMutated={() => {
            triggerReload();
            onScheduleSaved?.();
          }}
        />
      ) : (
      /* Filters & Slots List */
      <section className={localStyles.card}>
        <div className={localStyles.filterBar}>
          <div className={localStyles.statusChips}>
            {[
              { id: "ALL", en: "All", ru: "Все" },
              { id: "AVAILABLE", en: "Available", ru: "Доступные" },
              { id: "BOOKED", en: "Booked", ru: "Забронированные" },
              { id: "EXPIRED", en: "Expired", ru: "Истекшие" },
              { id: "CANCELLED", en: "Cancelled", ru: "Отменённые" },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`${localStyles.filterChip} ${
                  statusFilter === chip.id ? localStyles.filterChipActive : ""
                }`}
                onClick={() => setStatusFilter(chip.id)}
              >
                {tr(chip.en, chip.ru)}
              </button>
            ))}
          </div>

          <div className={localStyles.filterControls}>
            <div className={localStyles.dateFilterWrap}>
              <input
                type="date"
                aria-label={tr("Filter by date", "Фильтр по дате")}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
              {dateFilter && (
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() => setDateFilter("")}
                >
                  {tr("Clear", "Сбросить")}
                </button>
              )}
            </div>

            <label className={localStyles.pastCheck}>
              <input
                type="checkbox"
                checked={includePast}
                onChange={(e) => setIncludePast(e.target.checked)}
              />
              <span>{tr("Show past", "Показать прошедшие")}</span>
            </label>
          </div>
        </div>

        {slots.length === 0 ? (
          <div className={localStyles.emptyState}>
            <CalendarOff size={26} />
            <strong>
              {counts.total === 0
                ? tr(
                    "No availability slots published yet",
                    "Слоты доступности ещё не добавлены",
                  )
                : tr(
                    "No slots match the selected filters",
                    "Нет слотов по выбранным фильтрам",
                  )}
            </strong>
            <p>
              {counts.total === 0
                ? tr(
                    "No slots are created automatically. Click “Add Available Slot” to manually publish specific dates and times.",
                    "Слоты не создаются автоматически. Нажмите «Добавить слот», чтобы вручную опубликовать конкретные дату и время.",
                  )
                : tr(
                    "Try switching status filters or clearing the date filter.",
                    "Попробуйте изменить фильтр по статусу или сбросить дату.",
                  )}
            </p>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => openAddSlotModal()}
              style={{ marginTop: 6 }}
            >
              <Plus size={14} /> {tr("Add Available Slot", "Добавить слот")}
            </button>
          </div>
        ) : (
          <div className={localStyles.slotList}>
            {slots.map((slot) => {
              const badge = getStatusMeta(slot.status, tr);
              const isBooked = slot.status === "BOOKED";
              const isEditable = slot.status === "AVAILABLE";

              return (
                <div
                  key={slot.id}
                  className={`${localStyles.slotRow} ${
                    isBooked ? localStyles.slotRowBooked : ""
                  }`}
                >
                  <div className={localStyles.slotMain}>
                    <div className={localStyles.slotTopLine}>
                      <span className={`${localStyles.statusBadge} ${badge.cls}`}>
                        {slot.status === "AVAILABLE" ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <CalendarCheck size={11} />
                        )}{" "}
                        {badge.label}
                      </span>
                      <strong className={localStyles.slotDateLabel}>
                        {formatDateKeyFriendly(slot.hostDate || slot.date, lang)}
                      </strong>
                      <span className={localStyles.slotTimeRange}>
                        <Clock size={12} /> {slot.hostStartTime} – {slot.hostEndTime}
                      </span>
                      <span className={localStyles.slotMetaPill}>
                        {slot.durationMinutes} {tr("min", "мин")}
                      </span>
                      <span className={localStyles.slotMetaPill}>
                        <Globe size={11} />{" "}
                        {formatShortTimezoneLabel(slot.hostTimezone, lang)}
                      </span>
                    </div>

                    {slot.description && (
                      <div className={localStyles.slotDesc}>{slot.description}</div>
                    )}

                    {isBooked && slot.meeting && (
                      <div className={localStyles.bookedMeetingBox}>
                        <span>
                          <strong>{slot.meeting.title}</strong> ·{" "}
                          {slot.meeting.studentName}
                          {slot.meeting.studentEmail
                            ? ` (${slot.meeting.studentEmail})`
                            : ""}
                        </span>
                        {onOpenMeetingById && (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => onOpenMeetingById(slot.meeting.id)}
                          >
                            {tr("Open Meeting", "Открыть встречу")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={localStyles.slotActions}>
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => openEditSlotModal(slot)}
                      disabled={slot.status === "EXPIRED"}
                      title={
                        isBooked
                          ? tr(
                              "Booked slot — click to view meeting options",
                              "Слот забронирован — нажмите для перехода ко встрече",
                            )
                          : tr("Edit slot", "Редактировать слот")
                      }
                    >
                      <Pencil size={13} />{" "}
                      {isEditable
                        ? tr("Edit", "Изменить")
                        : tr("Edit", "Изменить")}
                    </button>
                    <button
                      type="button"
                      className={localStyles.deleteBtn}
                      onClick={() => requestDeleteSlot(slot)}
                      title={
                        isBooked
                          ? tr(
                              "Booked slot cannot be silently deleted",
                              "Забронированный слот нельзя удалить напрямую",
                            )
                          : tr("Delete slot", "Удалить слот")
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Add / Edit Manual Slot Modal */}
      {showSlotModal && (
        <Modal
          title={
            editingSlot
              ? tr("Edit Available Slot", "Редактировать слот")
              : tr("Add Available Slot", "Добавить доступный слот")
          }
          subtitle={tr(
            "Students will see this exact date and time as available for booking. You can add multiple slots on the same day.",
            "Студенты увидят именно эти дату и время. Вы можете добавить несколько слотов на один день.",
          )}
          onClose={() => setShowSlotModal(false)}
          maxWidth={540}
        >
          <form className={styles.formStack} onSubmit={handleSaveSlot}>
            {slotModalError && (
              <div role="alert" className={localStyles.errorBanner}>
                {slotModalError}
              </div>
            )}

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Date *", "Дата *")}</label>
                <input
                  type="date"
                  required
                  value={slotForm.date}
                  onChange={(e) =>
                    setSlotForm((p) => ({ ...p, date: e.target.value }))
                  }
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("Time Zone", "Часовой пояс")}</label>
                <WiseSelect
                  value={slotForm.timezone}
                  onChange={(v) => setSlotForm((p) => ({ ...p, timezone: v }))}
                  options={tzOptions}
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Start Time *", "Время начала *")}</label>
                <input
                  type="time"
                  required
                  value={slotForm.startTime}
                  onChange={(e) =>
                    setSlotForm((p) => ({ ...p, startTime: e.target.value }))
                  }
                />
              </div>

              <div className={styles.formField}>
                <label>{tr("End Time *", "Время окончания *")}</label>
                <input
                  type="time"
                  required
                  value={slotForm.endTime}
                  onChange={(e) =>
                    setSlotForm((p) => ({ ...p, endTime: e.target.value }))
                  }
                />
              </div>

              <div className={styles.formField}>
                <label>
                  {tr("Duration (optional)", "Длительность (опц.)")}
                </label>
                <WiseSelect
                  value={slotForm.durationMinutes}
                  onChange={(v) =>
                    setSlotForm((p) => ({ ...p, durationMinutes: v }))
                  }
                  options={[
                    { value: "", label: tr("Match full slot", "Весь интервал") },
                    { value: "15", label: tr("15 min", "15 мин") },
                    { value: "30", label: tr("30 min", "30 мин") },
                    { value: "45", label: tr("45 min", "45 мин") },
                    { value: "60", label: tr("60 min", "60 мин") },
                    { value: "90", label: tr("90 min", "90 мин") },
                  ]}
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>
                {tr("Description (optional)", "Описание / заметка (опц.)")}
              </label>
              <input
                value={slotForm.description}
                onChange={(e) =>
                  setSlotForm((p) => ({ ...p, description: e.target.value }))
                }
                placeholder={tr(
                  "e.g., Essay review, SAT prep check-in, General Q&A",
                  "Напр., Разбор эссе, проверка прогресса, консультация",
                )}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowSlotModal(false)}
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
                  : editingSlot
                    ? tr("Save Slot", "Сохранить")
                    : tr("Publish Slot", "Опубликовать слот")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Unbooked Slot Delete Confirmation */}
      {deleteTarget && (
        <ConfirmDialog
          title={tr("Delete Availability Slot?", "Удалить слот доступности?")}
          message={tr(
            `Remove the unbooked slot on ${formatDateKeyFriendly(deleteTarget.hostDate || deleteTarget.date, lang)} (${deleteTarget.hostStartTime}–${deleteTarget.hostEndTime})?`,
            `Удалить свободный слот ${formatDateKeyFriendly(deleteTarget.hostDate || deleteTarget.date, lang)} (${deleteTarget.hostStartTime}–${deleteTarget.hostEndTime})?`,
          )}
          confirmLabel={tr("Delete Slot", "Удалить")}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {/* Booked Slot Protection Modal */}
      {bookedGuard && (
        <Modal
          title={tr("Booked Slot Cannot Be Modified Directly", "Слот уже забронирован")}
          subtitle={tr(
            "Existing student meetings are protected from silent deletion or changes.",
            "Существующие встречи со студентами защищены от скрытого удаления.",
          )}
          onClose={() => setBookedGuard(null)}
          maxWidth={540}
        >
          <div className={localStyles.guardBody}>
            <div className={localStyles.warningBanner}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>{bookedGuard.message}</span>
            </div>

            {bookedGuard.meeting && (
              <div className={localStyles.guardMeetingCard}>
                <strong>{bookedGuard.meeting.title}</strong>
                <div>
                  {tr("Student:", "Студент:")} {bookedGuard.meeting.studentName}
                  {bookedGuard.meeting.studentEmail
                    ? ` (${bookedGuard.meeting.studentEmail})`
                    : ""}
                </div>
                <div>
                  {tr("Scheduled:", "Время:")}{" "}
                  {formatDateTime(
                    bookedGuard.meeting.scheduledStartAt,
                    lang,
                    viewerTimezone,
                  )}{" "}
                  ({bookedGuard.meeting.durationMinutes} {tr("min", "мин")})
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
                  {tr(
                    "Open Meeting to Reschedule / Cancel",
                    "Открыть встречу для переноса / отмены",
                  )}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
