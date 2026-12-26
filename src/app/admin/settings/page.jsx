"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CalendarRange,
  CheckCircle2,
  Database,
  Globe,
  Mail,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
  Star,
  Trash2,
} from "lucide-react";

import styles from "../Admin.module.css";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";
import { settingsApi } from "../../../lib/services/settingsApi";
import RequestCategoriesManager from "../../../components/requests/RequestCategoriesManager";
import { resourcesApi } from "../../../lib/services/resourcesApi";
import { assignmentsApi } from "../../../lib/services/assignmentsApi";
import { universitiesApi } from "../../../lib/services/universitiesApi";
import WiseSelect from "../../../components/common/WiseSelect";
import AccountTimezoneCard from "../../../components/common/AccountTimezoneCard";
import GoogleCalendarSettings from "../../../components/integrations/GoogleCalendarSettings/GoogleCalendarSettings";
import {
  getTimezoneOptions,
  resolveDefaultTimezone,
} from "../../../lib/timezoneUtils";

export default function AdminSettingsPage() {
  const { tr, locale } = useLanguage();

  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [newAssignCat, setNewAssignCat] = useState("");
  const [newResCat, setNewResCat] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [cycleError, setCycleError] = useState("");

  // Admission Cycles CRUD state
  const [showCycleModal, setShowCycleModal] = useState(false);
  const [editCycleTarget, setEditCycleTarget] = useState(null);
  const [cycleSaving, setCycleSaving] = useState(false);
  const [cycleDeleteTarget, setCycleDeleteTarget] = useState(null);
  const [showArchivedCycles, setShowArchivedCycles] = useState(false);
  const [cycleForm, setCycleForm] = useState({
    name: "",
    startDate: "",
    endDate: "",
    deadlineAt: "",
    description: "",
    status: "ACTIVE",
    setAsDefault: false,
  });

  const [reloadTick, setReloadTick] = useState(0);
  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    settingsApi
      .get()
      .then((res) => {
        if (!active) return;
        setData(res);
        setForm({
          platformName: res?.settings?.platformName || "WISE Admissions Platform",
          defaultCycleId: res?.settings?.defaultCycleId || "",
          defaultTimezone: resolveDefaultTimezone(res?.settings?.defaultTimezone),
          autoDeadlineReminders: Boolean(res?.settings?.autoDeadlineReminders),
          deadlineReminderDaysBefore: Number(res?.settings?.deadlineReminderDaysBefore ?? 3),
          escalateOverdueTasks: Boolean(res?.settings?.escalateOverdueTasks),
          allowStudentSelfArchive: Boolean(res?.settings?.allowStudentSelfArchive),
          requireCuratorApproval: Boolean(res?.settings?.requireCuratorApproval),
          notifyOnSubmission: Boolean(res?.settings?.notifyOnSubmission),
          digestFrequency: res?.settings?.digestFrequency || "DAILY",
        });
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : tr("Failed to load settings.", "Не удалось загрузить настройки."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await settingsApi.update(form);
      setNotice(tr("Platform settings saved to PostgreSQL.", "Настройки платформы сохранены в PostgreSQL."));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddAssignCategory = async (e) => {
    e.preventDefault();
    if (!newAssignCat.trim() || actionBusy) return;
    setActionBusy(true);
    setError("");
    try {
      await assignmentsApi.createCategory({ name: newAssignCat });
      setNewAssignCat("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddResourceCategory = async (e) => {
    e.preventDefault();
    if (!newResCat.trim() || actionBusy) return;
    setActionBusy(true);
    setError("");
    try {
      await resourcesApi.createCategory(newResCat);
      setNewResCat("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleArchiveResourceCategory = async (id) => {
    if (actionBusy) return;
    setActionBusy(true);
    setError("");
    try {
      await resourcesApi.archiveCategory(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const openCreateCycleModal = () => {
    setEditCycleTarget(null);
    setCycleError("");
    setCycleForm({
      name: "",
      startDate: "",
      endDate: "",
      deadlineAt: "",
      description: "",
      status: "ACTIVE",
      setAsDefault: false,
    });
    setShowCycleModal(true);
  };

  const openEditCycleModal = (cycle) => {
    setEditCycleTarget(cycle);
    setCycleError("");
    setCycleForm({
      name: cycle.name || "",
      startDate: cycle.startDate ? String(cycle.startDate).slice(0, 10) : "",
      endDate: cycle.endDate ? String(cycle.endDate).slice(0, 10) : "",
      deadlineAt: cycle.deadlineAt ? String(cycle.deadlineAt).slice(0, 10) : "",
      description: cycle.description || "",
      status: cycle.status || "ACTIVE",
      setAsDefault: Boolean(cycle.isDefault),
    });
    setShowCycleModal(true);
  };

  const handleSaveCycle = async (e) => {
    e.preventDefault();
    if (!cycleForm.name.trim()) return;
    setCycleSaving(true);
    setCycleError("");
    setNotice("");
    try {
      if (editCycleTarget) {
        await universitiesApi.updateCycle(editCycleTarget.id, cycleForm);
        setNotice(tr(`Admission cycle "${cycleForm.name}" updated.`, `Цикл «${cycleForm.name}» обновлён.`));
      } else {
        await universitiesApi.createCycle(cycleForm);
        setNotice(tr(`Admission cycle "${cycleForm.name}" created.`, `Цикл «${cycleForm.name}» создан.`));
      }
      setShowCycleModal(false);
      await load();
    } catch (err) {
      setCycleError(err instanceof Error ? err.message : tr("Failed to save admission cycle.", "Не удалось сохранить цикл."));
    } finally {
      setCycleSaving(false);
    }
  };

  const handleActivateCycle = async (cycle, setAsDefault = false) => {
    if (actionBusy) return;
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      await universitiesApi.activateCycle(cycle.id, { setAsDefault });
      setNotice(
        setAsDefault
          ? tr(`"${cycle.name}" is now the active default cycle.`, `Цикл «${cycle.name}» установлен как активный по умолчанию.`)
          : tr(`"${cycle.name}" activated.`, `Цикл «${cycle.name}» активирован.`),
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeactivateCycle = async (cycle) => {
    if (actionBusy) return;
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      await universitiesApi.deactivateCycle(cycle.id);
      setNotice(tr(`"${cycle.name}" deactivated (existing student & application links preserved).`, `Цикл «${cycle.name}» деактивирован (исторические связи сохранены).`));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleArchiveCycle = async (cycle) => {
    if (actionBusy) return;
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      await universitiesApi.archiveCycle(cycle.id);
      setNotice(tr(`"${cycle.name}" archived.`, `Цикл «${cycle.name}» архивирован.`));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRestoreCycle = async (cycle) => {
    if (actionBusy) return;
    setActionBusy(true);
    setError("");
    setNotice("");
    try {
      await universitiesApi.restoreCycle(cycle.id);
      setNotice(tr(`"${cycle.name}" restored.`, `Цикл «${cycle.name}» восстановлен.`));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDeleteCycle = async () => {
    if (!cycleDeleteTarget) return;
    setError("");
    setNotice("");
    try {
      await universitiesApi.deleteCycle(cycleDeleteTarget.id);
      setNotice(tr(`Admission cycle "${cycleDeleteTarget.name}" deleted.`, `Цикл «${cycleDeleteTarget.name}» удалён.`));
      setCycleDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
      setCycleDeleteTarget(null);
    }
  };

  const runtime = data?.runtime || {};

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("SYSTEM CONFIGURATION", "СИСТЕМНЫЕ НАСТРОЙКИ")}
          </div>
          <h1>{tr("Platform Settings", "Настройки платформы")}</h1>
          <p>
            {tr(
              "Configure global defaults, reminder rules, categories, and inspect safe runtime infrastructure status.",
              "Настройте общие параметры, напоминания, категории и проверьте статус инфраструктуры.",
            )}
          </p>
        </div>

        <button type="button" className={styles.secondaryButton} onClick={load} disabled={loading}>
          <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
        </button>
      </section>

      {notice && (
        <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 10, background: "var(--wise-success-bg)", border: "1px solid var(--wise-success-border)", color: "var(--wise-success-text)", fontSize: 13.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div style={{ marginBottom: 14, padding: "10px 14px", borderRadius: 10, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13.5 }}>
          {error}
        </div>
      )}

      {/* Safe Runtime Infrastructure Status (Zero Secrets) */}
      <section className={styles.statsGrid4} style={{ marginBottom: 18 }}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Mail size={19} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Email Provider", "Почтовый провайдер")}</span>
            <strong style={{ fontSize: 16, textTransform: "uppercase" }}>
              {runtime.mailProvider || "—"}
            </strong>
            <small style={{ color: "var(--wise-muted)", fontSize: 11 }}>
              {runtime.smtpConfigured
                ? tr("SMTP active", "SMTP активен")
                : tr("Dev / Memory mode", "Режим разработки / памяти")}
            </small>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <Database size={19} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Private Storage (S3/R2)", "Хранилище S3/R2")}</span>
            <strong style={{ fontSize: 16 }}>
              {runtime.storageConfigured ? tr("Configured", "Подключено") : tr("Standby", "Ожидание")}
            </strong>
            <small style={{ color: "var(--wise-muted)", fontSize: 11 }}>
              {runtime.storageConfigured
                ? runtime.storageProvider
                : tr("Metadata tracking active", "Учёт метаданных активен")}
            </small>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <Server size={19} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Redis / Queues", "Redis / Очереди")}</span>
            <strong style={{ fontSize: 16 }}>
              {runtime.redisEnabled ? tr("Enabled", "Включён") : tr("In-Process", "В процессе")}
            </strong>
            <small style={{ color: "var(--wise-muted)", fontSize: 11 }}>
              {tr("Idempotent DB dedupe active", "Идемпотентная защита БД")}
            </small>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <ShieldCheck size={19} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Environment", "Окружение")}</span>
            <strong style={{ fontSize: 16, textTransform: "uppercase" }}>
              {runtime.nodeEnv || "development"}
            </strong>
            <small style={{ color: "var(--wise-muted)", fontSize: 11 }}>
              {tr("PostgreSQL connected", "PostgreSQL подключена")}
            </small>
          </div>
        </div>
      </section>

      {/* Personal Admin Time Zone & Google Calendar Integration */}
      <div style={{ display: "flex", flexDirection: "column", gap: 18, marginBottom: 18 }}>
        <AccountTimezoneCard />
        <GoogleCalendarSettings returnPath="/admin/settings" />
      </div>

      {loading || !form ? (
        <section className={styles.panel}>
          <p style={{ color: "var(--wise-muted)" }}>{tr("Loading settings...", "Загрузка настроек...")}</p>
        </section>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18, alignItems: "start" }}>
          <section className={styles.panel}>
            <div className={styles.panelHeader}>
              <div>
                <h2>
                  <Globe size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                  {tr("General & Workflow Rules", "Общие правила платформы")}
                </h2>
              </div>
            </div>

            <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className={styles.formGroup}>
                <label>{tr("Platform Name", "Название платформы")}</label>
                <input
                  type="text"
                  required
                  value={form.platformName}
                  onChange={(e) => setForm((f) => ({ ...f, platformName: e.target.value }))}
                />
              </div>

              <div className={styles.formGrid}>
                <div className={styles.formGroup}>
                  <label>{tr("Default Admission Cycle", "Цикл по умолчанию")}</label>
                  <WiseSelect
                    value={form.defaultCycleId}
                    onChange={(val) => setForm((f) => ({ ...f, defaultCycleId: val }))}
                    options={[
                      { value: "", label: tr("None", "Не выбран") },
                      ...(data?.cycles || [])
                        .filter((c) => !c.archivedAt && c.status === "ACTIVE")
                        .map((c) => ({ value: c.id, label: c.name })),
                    ]}
                  />
                </div>

                <div className={styles.formGroup}>
                  <label>{tr("Default Time Zone", "Часовой пояс по умолчанию")}</label>
                  <WiseSelect
                    ariaLabel={tr("Default Time Zone", "Часовой пояс по умолчанию")}
                    value={form.defaultTimezone}
                    onChange={(val) => setForm((f) => ({ ...f, defaultTimezone: val }))}
                    options={getTimezoneOptions([form.defaultTimezone], locale)}
                  />
                </div>
              </div>

              <div className={styles.formGrid}>
                <div className={styles.formGroup}>
                  <label>{tr("Reminder Lead Time (Days)", "Напоминание за (дней)")}</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={form.deadlineReminderDaysBefore}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        deadlineReminderDaysBefore: Number(e.target.value) || 3,
                      }))
                    }
                  />
                </div>

                <div className={styles.formGroup}>
                  <label>{tr("Default Digest Frequency", "Частота дайджеста")}</label>
                  <WiseSelect
                    value={form.digestFrequency}
                    onChange={(val) => setForm((f) => ({ ...f, digestFrequency: val }))}
                    options={[
                      { value: "IMMEDIATE", label: tr("Immediate", "Мгновенно") },
                      { value: "DAILY", label: tr("Daily", "Ежедневно") },
                      { value: "WEEKLY", label: tr("Weekly", "Еженедельно") },
                    ]}
                  />
                </div>
              </div>

              {[
                {
                  key: "autoDeadlineReminders",
                  label: tr("Enable automatic deadline reminders", "Включить авто-напоминания о дедлайнах"),
                  desc: tr("Notify students, curators, and mentors before upcoming deadlines.", "Напоминать студентам, кураторам и менторам о приближающихся дедлайнах."),
                },
                {
                  key: "escalateOverdueTasks",
                  label: tr("Escalate overdue assignments to responsible staff", "Эскалировать просроченные задания кураторам и менторам"),
                  desc: tr("Alert the responsible Curator or Mentor when a student misses a due date.", "Отправлять оповещения ответственному куратору или ментору при просрочке заданий."),
                },
                {
                  key: "requireCuratorApproval",
                  label: tr("Require staff approval for goal completion", "Требовать подтверждение куратора или ментора для целей"),
                  desc: tr("Keep student goal milestones aligned with Curator and Mentor review.", "Согласовывать завершение целей с проверкой куратора или ментора."),
                },
                {
                  key: "notifyOnSubmission",
                  label: tr("Notify responsible reviewer on every student submission", "Уведомлять проверяющего о каждой сдаче"),
                  desc: tr("Instant notification to the responsible Curator or Mentor whenever a student submits work.", "Мгновенное уведомление ответственному куратору или ментору при отправке работы студентом."),
                },
                {
                  key: "allowStudentSelfArchive",
                  label: tr("Allow student self-archive (Not recommended)", "Разрешить самоархивацию студентов"),
                  desc: tr("Keep disabled to prevent accidental account deactivation.", "Рекомендуется оставить выключенным во избежание случайной архивации."),
                },
              ].map((toggle) => {
                const isOn = Boolean(form[toggle.key]);
                return (
                  <div
                    key={toggle.key}
                    className={styles.toggleRow}
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: "1px solid var(--wise-border)",
                      background: isOn ? "var(--wise-surface-alt)" : "var(--wise-surface)",
                    }}
                  >
                    <div>
                      <strong style={{ display: "block", fontSize: 13.5, color: "var(--wise-navy)" }}>
                        {toggle.label}
                      </strong>
                      <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>{toggle.desc}</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isOn}
                      className={`${styles.switchBtn} ${isOn ? styles.switchBtnActive : ""}`}
                      onClick={() =>
                        setForm((f) => ({ ...f, [toggle.key]: !Boolean(f[toggle.key]) }))
                      }
                    >
                      <span className={styles.switchThumb} />
                    </button>
                  </div>
                );
              })}

              <div>
                <button type="submit" className={styles.primaryButton} disabled={saving}>
                  <Save size={14} />
                  {saving ? tr("Saving...", "Сохранение...") : tr("Save Settings", "Сохранить настройки")}
                </button>
              </div>
            </form>
          </section>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {/* Assignment Categories */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>{tr("Assignment Categories", "Категории заданий")}</h2>
                </div>
              </div>
              <form onSubmit={handleAddAssignCategory} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <input
                  type="text"
                  className={styles.selectInput}
                  style={{ flex: 1 }}
                  placeholder={tr("New category name...", "Новая категория...")}
                  value={newAssignCat}
                  onChange={(e) => setNewAssignCat(e.target.value)}
                />
                <button type="submit" className={styles.primaryButton} disabled={actionBusy || !newAssignCat.trim()}>
                  <Plus size={14} />
                </button>
              </form>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(data?.assignmentCategories || []).map((c) => (
                  <span key={c.id} className={`${styles.badge} ${styles.badgeBlue}`}>
                    {c.name}
                  </span>
                ))}
              </div>
            </section>

            {/* Resource Categories */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>{tr("Resource Categories", "Категории материалов")}</h2>
                </div>
              </div>
              <form onSubmit={handleAddResourceCategory} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <input
                  type="text"
                  className={styles.selectInput}
                  style={{ flex: 1 }}
                  placeholder={tr("New resource category...", "Новая категория...")}
                  value={newResCat}
                  onChange={(e) => setNewResCat(e.target.value)}
                />
                <button type="submit" className={styles.primaryButton} disabled={actionBusy || !newResCat.trim()}>
                  <Plus size={14} />
                </button>
              </form>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(data?.resourceCategories || []).map((c) => (
                  <div
                    key={c.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "var(--wise-surface-alt)",
                      border: "1px solid var(--wise-border)",
                      fontSize: 13,
                    }}
                  >
                    <span>{c.name}</span>
                    <button
                      type="button"
                      className={styles.smallButton}
                      onClick={() => handleArchiveResourceCategory(c.id)}
                      title={tr("Archive", "Архив")}
                    >
                      <Archive size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Admission Cycles Management */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2>
                    <CalendarRange size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                    {tr("Admission Cycles", "Циклы поступления")}
                  </h2>
                  <p style={{ fontSize: 12, color: "var(--wise-muted)", margin: "4px 0 0" }}>
                    {tr(
                      "Manage intake cycles (e.g. 2027-2028). Deactivating or archiving preserves all linked student and application history.",
                      "Управление циклами приёма. Деактивация или архивация сохраняет все существующие связи студентов и заявок.",
                    )}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => setShowArchivedCycles((v) => !v)}
                  >
                    {showArchivedCycles ? tr("Hide Archived", "Скрыть архив") : tr("Show Archived", "Показать архив")}
                  </button>
                  <button type="button" className={styles.primaryButton} onClick={openCreateCycleModal}>
                    <Plus size={14} /> {tr("New Cycle", "Новый цикл")}
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                {(data?.cycles || [])
                  .filter((c) => showArchivedCycles || !c.archivedAt)
                  .map((c) => {
                    const isArchived = Boolean(c.archivedAt);
                    const isActive = c.status === "ACTIVE" && !isArchived;
                    const linkedCount = (c.studentCount ?? 0) + (c.applicationCount ?? 0);
                    return (
                      <div
                        key={c.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          padding: "10px 12px",
                          borderRadius: 10,
                          border: "1px solid var(--wise-border)",
                          background: "var(--wise-surface-alt)",
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ minWidth: 160 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong>{c.name}</strong>
                            <StatusBadge value={isArchived ? "Archived" : isActive ? "Active" : "Closed"} />
                            {c.isDefault && (
                              <span className={`${styles.badge} ${styles.badgePurple}`}>
                                {tr("Default", "По умолчанию")}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 3 }}>
                            {c.startDate ? `${String(c.startDate).slice(0, 10)} → ` : ""}
                            {c.endDate ? String(c.endDate).slice(0, 10) : c.deadlineAt ? `Deadline: ${String(c.deadlineAt).slice(0, 10)}` : tr("No dates set", "Даты не заданы")}
                            {` · ${c.studentCount ?? 0} ${tr("students", "студ.")} · ${c.applicationCount ?? 0} ${tr("apps", "заяв.")}`}
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={tr("Edit cycle", "Редактировать цикл")}
                            onClick={() => openEditCycleModal(c)}
                          >
                            <Pencil size={13} />
                          </button>
                          {!isArchived && !c.isDefault && (
                            <button
                              type="button"
                              className={styles.smallButton}
                              title={tr("Set as active default cycle", "Сделать активным по умолчанию")}
                              onClick={() => handleActivateCycle(c, true)}
                            >
                              <Star size={12} /> {tr("Set Default", "По умолч.")}
                            </button>
                          )}
                          {!isArchived && (
                            isActive ? (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                title={tr("Deactivate cycle", "Деактивировать")}
                                onClick={() => handleDeactivateCycle(c)}
                              >
                                <Power size={13} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={styles.iconActionBtn}
                                title={tr("Activate cycle", "Активировать")}
                                onClick={() => handleActivateCycle(c, false)}
                              >
                                <Power size={13} />
                              </button>
                            )
                          )}
                          {!isArchived ? (
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("Archive cycle", "Архивировать")}
                              onClick={() => handleArchiveCycle(c)}
                            >
                              <Archive size={13} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={styles.iconActionBtn}
                              title={tr("Restore cycle", "Восстановить")}
                              onClick={() => handleRestoreCycle(c)}
                            >
                              <RotateCcw size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                            disabled={linkedCount > 0 || c.isDefault}
                            title={
                              linkedCount > 0 || c.isDefault
                                ? tr("Cannot delete cycle with linked students/applications", "Нельзя удалить цикл с привязанными записями")
                                : tr("Delete unused cycle", "Удалить неиспользуемый цикл")
                            }
                            onClick={() => setCycleDeleteTarget(c)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                <div style={{ borderTop: "1px solid var(--wise-border)", paddingTop: 8, color: "var(--wise-muted)" }}>
                  {tr("Active student groups", "Активные группы студентов")}:{" "}
                  <strong>{(data?.groups || []).length}</strong>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {!loading && !error && (
        <div style={{ marginTop: 18 }}>
          <RequestCategoriesManager />
        </div>
      )}

      {showCycleModal && (
        <Modal
          title={
            editCycleTarget
              ? tr(`Edit Cycle — ${editCycleTarget.name}`, `Редактировать цикл — ${editCycleTarget.name}`)
              : tr("Create Admission Cycle", "Создать цикл поступления")
          }
          onClose={() => {
            setCycleError("");
            setShowCycleModal(false);
          }}
        >
          <form onSubmit={handleSaveCycle} className={styles.formStack}>
            {cycleError && (
              <div role="alert" style={{ padding: "8px 12px", borderRadius: 8, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13 }}>
                {cycleError}
              </div>
            )}
            <div className={styles.formField}>
              <label>{tr("Cycle Name *", "Название цикла *")}</label>
              <input
                required
                value={cycleForm.name}
                onChange={(e) => setCycleForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="2028-2029"
              />
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Start Date", "Дата начала")}</label>
                <input
                  type="date"
                  value={cycleForm.startDate}
                  onChange={(e) => setCycleForm((f) => ({ ...f, startDate: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("End Date", "Дата окончания")}</label>
                <input
                  type="date"
                  value={cycleForm.endDate}
                  onChange={(e) => setCycleForm((f) => ({ ...f, endDate: e.target.value }))}
                />
              </div>
            </div>
            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>{tr("Primary Deadline", "Основной дедлайн")}</label>
                <input
                  type="date"
                  value={cycleForm.deadlineAt}
                  onChange={(e) => setCycleForm((f) => ({ ...f, deadlineAt: e.target.value }))}
                />
              </div>
              <div className={styles.formField}>
                <label>{tr("Status", "Статус")}</label>
                <WiseSelect
                  value={cycleForm.status}
                  onChange={(val) => setCycleForm((f) => ({ ...f, status: val }))}
                  options={[
                    { value: "ACTIVE", label: tr("Active", "Активный") },
                    { value: "CLOSED", label: tr("Closed", "Закрытый") },
                  ]}
                />
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <textarea
                rows={2}
                value={cycleForm.description}
                onChange={(e) => setCycleForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            {!editCycleTarget && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={cycleForm.setAsDefault}
                  onChange={(e) => setCycleForm((f) => ({ ...f, setAsDefault: e.target.checked }))}
                />
                <span>{tr("Set as default active cycle", "Установить как цикл по умолчанию")}</span>
              </label>
            )}
            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowCycleModal(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={cycleSaving}>
                {cycleSaving ? tr("Saving...", "Сохранение...") : tr("Save Cycle", "Сохранить цикл")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {cycleDeleteTarget && (
        <ConfirmDialog
          title={tr("Delete Admission Cycle?", "Удалить цикл поступления?")}
          message={tr(
            `Are you sure you want to permanently delete "${cycleDeleteTarget.name}"?`,
            `Вы уверены, что хотите навсегда удалить цикл «${cycleDeleteTarget.name}»?`,
          )}
          confirmLabel={tr("Delete", "Удалить")}
          danger
          onCancel={() => setCycleDeleteTarget(null)}
          onConfirm={handleConfirmDeleteCycle}
        />
      )}
    </div>
  );
}
