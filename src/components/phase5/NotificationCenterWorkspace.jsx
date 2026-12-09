"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Mail,
  Megaphone,
  MessageSquareText,
  RefreshCw,
  Send,
  Settings,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { toSafeAppHref } from "../../lib/urlSafety";
import { notificationsApi } from "../../lib/services/notificationsApi";
import { settingsApi } from "../../lib/services/settingsApi";
import { studentsApi } from "../../lib/services/studentsApi";
import { curatorsApi } from "../../lib/services/curatorsApi";

const EVENT_STYLES = {
  NEW_ASSIGNMENT: { icon: ClipboardList, bg: "var(--wise-info-bg)", color: "var(--wise-info-text)", labelEn: "Assignment", labelRu: "Задание" },
  NEW_GOAL: { icon: CheckCircle2, bg: "var(--wise-purple-bg)", color: "var(--wise-purple-text)", labelEn: "Goal", labelRu: "Цель" },
  DEADLINE_CHANGED: { icon: CalendarClock, bg: "var(--wise-warning-bg)", color: "var(--wise-warning-text)", labelEn: "Deadline", labelRu: "Перенос срока" },
  DEADLINE_REMINDER: { icon: Clock3, bg: "var(--wise-warning-bg)", color: "var(--wise-warning-text)", labelEn: "Reminder", labelRu: "Напоминание" },
  OVERDUE: { icon: AlertTriangle, bg: "var(--wise-danger-bg)", color: "var(--wise-danger-text)", labelEn: "Overdue", labelRu: "Просрочка" },
  NEW_FEEDBACK: { icon: MessageSquareText, bg: "var(--wise-info-bg)", color: "var(--wise-info-text)", labelEn: "Feedback", labelRu: "Обратная связь" },
  SUBMISSION_APPROVED: { icon: CheckCircle2, bg: "var(--wise-success-bg)", color: "var(--wise-success-text)", labelEn: "Approved", labelRu: "Одобрено" },
  REVISION_REQUIRED: { icon: AlertTriangle, bg: "var(--wise-warning-bg)", color: "var(--wise-warning-text)", labelEn: "Revision", labelRu: "Доработка" },
  NEW_PLAN_VERSION: { icon: Megaphone, bg: "var(--wise-info-bg)", color: "var(--wise-info-text)", labelEn: "Update", labelRu: "Обновление" },
};

/**
 * Polished live Notification Center shared by Admin, Curator, and Student portals.
 */
export default function NotificationCenterWorkspace({ role = "ADMIN" }) {
  const { tr, lang } = useLanguage();
  const isAdmin = role === "ADMIN";
  const canBroadcast = role === "ADMIN" || role === "CURATOR";

  const [activeTab, setActiveTab] = useState("inbox"); // inbox | broadcasts | preferences
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mailProvider, setMailProvider] = useState("memory");
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [broadcasts, setBroadcasts] = useState([]);
  const [prefs, setPrefs] = useState(null);
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [showCompose, setShowCompose] = useState(false);
  const [broadcastForm, setBroadcastForm] = useState({
    title: "",
    message: "",
    recipientScope: "ALL_STUDENTS",
    targetGroupId: "",
    targetStudentId: "",
  });

  const loadInbox = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  const loadBroadcasts = useCallback(async () => {
    if (!canBroadcast) return;
    try {
      const res = await notificationsApi.listBroadcasts({ limit: 30 });
      setBroadcasts(res.data || []);
    } catch {
      // ignore
    }
  }, [canBroadcast]);

  const emitUnreadCount = useCallback((nextCount) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("wise:notifications-updated", {
          detail: { unreadCount: Math.max(0, Number(nextCount) || 0) },
        }),
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    notificationsApi
      .list({ limit: 50, unreadOnly })
      .then((res) => {
        if (!active) return;
        setItems(res.data || []);
        setUnreadCount(res.unreadCount);
        emitUnreadCount(res.unreadCount);
        setMailProvider(res.mailProvider || "memory");
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load notifications.", "Не удалось загрузить уведомления."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [unreadOnly, reloadTick, tr, emitUnreadCount]);

  useEffect(() => {
    let active = true;
    if (canBroadcast) {
      notificationsApi
        .listBroadcasts({ limit: 30 })
        .then((res) => {
          if (active) setBroadcasts(res.data || []);
        })
        .catch(() => {});
    }
    notificationsApi
      .getPreferences()
      .then((p) => {
        if (active) setPrefs(p);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [canBroadcast]);

  useEffect(() => {
    if (!canBroadcast) return;
    let active = true;
    async function loadTargets() {
      try {
        const ref = await settingsApi.getReference();
        if (active) setGroups(ref?.groups || []);
        if (role === "ADMIN") {
          const st = await studentsApi.list({ limit: 100, status: "ACTIVE" });
          if (active) setStudents(st.data || []);
        } else {
          const st = await curatorsApi.getMyStudents({ limit: 100 });
          if (active) {
            setStudents(
              (st.data || [])
                .filter((r) => r.assignmentRole === "PRIMARY" && r.student)
                .map((r) => r.student),
            );
          }
        }
      } catch {
        // ignore
      }
    }
    void loadTargets();
    return () => {
      active = false;
    };
  }, [canBroadcast, role]);

  const handleMarkRead = async (n) => {
    if (n.isRead) return;
    try {
      await notificationsApi.markRead(n.id);
      const next = Math.max(0, unreadCount - 1);
      setUnreadCount(next);
      emitUnreadCount(next);
      loadInbox();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to update notification.", "Не удалось обновить уведомление."),
      );
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      await notificationsApi.markAllRead();
      setUnreadCount(0);
      emitUnreadCount(0);
      loadInbox();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to mark all as read.", "Не удалось отметить уведомления прочитанными."),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleArchive = async (id) => {
    try {
      const target = items.find((item) => item.id === id);
      await notificationsApi.archive(id);
      if (target && !target.isRead) {
        const next = Math.max(0, unreadCount - 1);
        setUnreadCount(next);
        emitUnreadCount(next);
      }
      loadInbox();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Failed to archive notification.", "Не удалось архивировать уведомление."),
      );
    }
  };

  const handleSendBroadcast = async (e) => {
    e.preventDefault();
    if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await notificationsApi.createBroadcast(broadcastForm);
      setShowCompose(false);
      setBroadcastForm({
        title: "",
        message: "",
        recipientScope: "ALL_STUDENTS",
        targetGroupId: "",
        targetStudentId: "",
      });
      setNotice(
        tr(
          `Announcement sent to ${res.deliveredCount} recipient(s). They will see it in their Notifications immediately.`,
          `Объявление отправлено получателям: ${res.deliveredCount}. Оно сразу появится у них в уведомлениях.`,
        ),
      );
      setActiveTab("broadcasts");
      await loadBroadcasts();
      loadInbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunReminders = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await notificationsApi.runReminders();
      setNotice(
        tr(
          `Reminder sweep completed: ${res?.sent3Day ?? 0} (3-day), ${res?.sent24Hour ?? 0} (24h), ${res?.sentOverdue ?? 0} (overdue).`,
          `Проверка напоминаний завершена: 3 дня — ${res?.sent3Day ?? 0}, 24ч — ${res?.sent24Hour ?? 0}, просрочки — ${res?.sentOverdue ?? 0}.`,
        ),
      );
      loadInbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSavePrefs = async (e) => {
    e.preventDefault();
    if (!prefs) return;
    setBusy(true);
    try {
      const updated = await notificationsApi.updatePreferences({
        newSubmissions: Boolean(prefs.newSubmissions),
        overdueAlerts: Boolean(prefs.overdueAlerts),
        deadlineReminders: Boolean(prefs.deadlineReminders),
        goalReviewRequests: Boolean(prefs.goalReviewRequests),
        assignmentUpdates: Boolean(prefs.assignmentUpdates),
        feedbackAlerts: Boolean(prefs.feedbackAlerts),
        emailEnabled: Boolean(prefs.emailEnabled),
        inAppEnabled: Boolean(prefs.inAppEnabled),
        digestFrequency: prefs.digestFrequency || "DAILY",
      });
      setPrefs(updated);
      setNotice(tr("Notification preferences saved.", "Настройки уведомлений сохранены."));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("NOTIFICATION CENTER", "ЦЕНТР УВЕДОМЛЕНИЙ")}
          </div>
          <h1>{tr("Notifications", "Уведомления")}</h1>
          <p>
            {tr(
              "Stay up to date with assignment reviews, deadlines, advisor notes, and cohort announcements.",
              "Все обновления по заданиям, дедлайнам, заметкам куратора и объявлениям в одном месте.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          {isAdmin && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={handleRunReminders}
              disabled={busy}
            >
              <Clock3 size={14} /> {tr("Run Reminders Now", "Запустить напоминания")}
            </button>
          )}
          {canBroadcast && (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setShowCompose(true)}
            >
              <Megaphone size={14} /> {tr("Send Announcement", "Сделать объявление")}
            </button>
          )}
          <button type="button" className={styles.secondaryButton} onClick={loadInbox} disabled={loading}>
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
        </div>
      </section>

      {notice && (
        <div style={{ marginBottom: 14, padding: "12px 16px", borderRadius: 12, background: "var(--wise-success-bg)", border: "1px solid var(--wise-success-border)", color: "var(--wise-success-text)", fontSize: 13.5, fontWeight: 600 }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{ marginBottom: 14, padding: "12px 16px", borderRadius: 12, background: "var(--wise-danger-bg)", border: "1px solid var(--wise-danger-border)", color: "var(--wise-danger-text)", fontSize: 13.5 }}>
          {error}
        </div>
      )}

      <div className={styles.tabsBar} style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "inbox" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("inbox")}
        >
          <Bell size={14} />
          {tr("Inbox", "Входящие")}
          {unreadCount > 0 && <span className={styles.filterCount}>{unreadCount}</span>}
        </button>
        {canBroadcast && (
          <button
            type="button"
            className={`${styles.tabBtn} ${activeTab === "broadcasts" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("broadcasts")}
          >
            <Megaphone size={14} /> {tr("Announcements", "Рассылки")} ({broadcasts.length})
          </button>
        )}
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "preferences" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("preferences")}
        >
          <Settings size={14} /> {tr("Preferences", "Настройки")}
        </button>
      </div>

      {activeTab === "inbox" && (
        <section className={styles.panelFlush}>
          <div className={styles.toolbar}>
            <div className={styles.filterGroup}>
              <button
                type="button"
                className={`${styles.filterPill} ${!unreadOnly ? styles.filterPillActive : ""}`}
                onClick={() => setUnreadOnly(false)}
              >
                {tr("All Notifications", "Все уведомления")}
              </button>
              <button
                type="button"
                className={`${styles.filterPill} ${unreadOnly ? styles.filterPillActive : ""}`}
                onClick={() => setUnreadOnly(true)}
              >
                {tr("Unread Only", "Только непрочитанные")} ({unreadCount})
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ fontSize: 12, color: "var(--wise-muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Mail size={13} /> {tr("Email", "Почта")}: {mailProvider.toUpperCase()}
              </span>
              {unreadCount > 0 && (
                <button type="button" className={styles.smallButton} onClick={handleMarkAllRead} disabled={busy}>
                  <CheckCheck size={14} /> {tr("Mark All Read", "Прочитать все")}
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <div className={styles.emptyState}>
              <Bell size={28} />
              <h3>{tr("Loading notifications...", "Загрузка уведомлений...")}</h3>
            </div>
          ) : items.length === 0 ? (
            <div className={styles.emptyState}>
              <Bell size={30} />
              <h3>{tr("You are all caught up!", "Новых уведомлений нет")}</h3>
              <p>
                {unreadOnly
                  ? tr("No unread notifications remaining.", "Все уведомления уже прочитаны.")
                  : tr("Notifications about assignments, deadlines, and notes will appear here.", "Уведомления о заданиях, дедлайнах и заметках появятся здесь.")}
              </p>
            </div>
          ) : (
            <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              {items.map((n) => {
                const rawHref = isAdmin ? n.adminHref || n.targetHref : n.targetHref;
                const href = toSafeAppHref(rawHref, null);
                const ev = EVENT_STYLES[n.eventType] || EVENT_STYLES.NEW_PLAN_VERSION;
                const Icon = ev.icon;
                return (
                  <div
                    key={n.id}
                    style={{
                      padding: "14px 16px",
                      borderRadius: 14,
                      border: n.isRead ? "1px solid var(--wise-border)" : "1.5px solid var(--wise-accent-border)",
                      background: n.isRead ? "var(--wise-surface)" : "var(--wise-info-bg)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 14,
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div style={{ display: "flex", gap: 12, flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 11,
                          background: ev.bg,
                          color: ev.color,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={18} />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          {!n.isRead && (
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: "var(--wise-accent)",
                                display: "inline-block",
                              }}
                            />
                          )}
                          <strong style={{ fontSize: 14.5, color: "var(--wise-navy)" }}>{n.title}</strong>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: ev.color,
                              background: ev.bg,
                              padding: "2px 8px",
                              borderRadius: 999,
                            }}
                          >
                            {lang === "ru" ? ev.labelRu : ev.labelEn}
                          </span>
                        </div>

                        <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--wise-text-secondary)", lineHeight: 1.55 }}>
                          {n.message}
                        </p>

                        <div style={{ marginTop: 7, fontSize: 11.5, color: "var(--wise-muted)", display: "flex", gap: 10, flexWrap: "wrap" }}>
                          <span>{n.senderName}</span>
                          <span>·</span>
                          <span>{n.sentAt ? new Date(n.sentAt).toLocaleString() : n.sentDate}</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexShrink: 0, alignItems: "center" }}>
                      {href && (
                        <Link
                          href={href}
                          className={styles.smallButton}
                          onClick={() => void handleMarkRead(n)}
                        >
                          {tr("Open", "Открыть")}
                        </Link>
                      )}
                      {!n.isRead && (
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => handleMarkRead(n)}
                        >
                          {tr("Mark Read", "Прочитано")}
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => handleArchive(n.id)}
                        title={tr("Archive", "В архив")}
                      >
                        <Archive size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === "broadcasts" && canBroadcast && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Sent Announcements", "История рассылок")}</h2>
              <p>{tr("Announcements delivered to students, groups, or curators", "Объявления, отправленные студентам, группам или кураторам")}</p>
            </div>
          </div>
          {broadcasts.length === 0 ? (
            <div className={styles.emptyState}>
              <Megaphone size={28} />
              <h3>{tr("No announcements sent yet", "Рассылок пока нет")}</h3>
            </div>
          ) : (
            <div className={styles.listStack}>
              {broadcasts.map((b) => (
                <div key={b.id} className={styles.listRow} style={{ padding: 14, borderRadius: 12, border: "1px solid var(--wise-border)", background: "var(--wise-surface-alt)" }}>
                  <div>
                    <strong style={{ color: "var(--wise-navy)", fontSize: 14.5 }}>{b.title}</strong>
                    <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--wise-text-secondary)" }}>{b.message}</p>
                    <div style={{ fontSize: 11.5, color: "var(--wise-muted)", marginTop: 6 }}>
                      {b.senderName} · {b.recipientScope} · {b.totalRecipients}{" "}
                      {tr("recipients", "получ.")} · {b.sentDate}
                    </div>
                  </div>
                  <StatusBadge value="Published" />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === "preferences" && prefs && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Notification Preferences", "Настройки уведомлений")}</h2>
              <p>{tr("Control which events trigger in-app and email alerts.", "Выберите, по каким событиям получать уведомления.")}</p>
            </div>
          </div>
          <form onSubmit={handleSavePrefs} style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 580 }}>
            {[
              { key: "inAppEnabled", label: tr("In-App Notifications", "Уведомления внутри платформы") },
              { key: "emailEnabled", label: tr("Email Notifications", "Уведомления на email") },
              { key: "assignmentUpdates", label: tr("New Assignments & Updates", "Новые задания и обновления") },
              { key: "deadlineReminders", label: tr("Deadline Reminders (3-day & 24h)", "Напоминания о дедлайнах (3 дня и 24ч)") },
              { key: "overdueAlerts", label: tr("Overdue Alerts", "Оповещения о просрочках") },
              { key: "feedbackAlerts", label: tr("Advisor Notes, Reviews & Feedback", "Заметки куратора, проверки и обратная связь") },
              { key: "newSubmissions", label: tr("Student Submissions (Staff)", "Новые сдачи студентов") },
              { key: "goalReviewRequests", label: tr("Goal & Plan Updates", "Обновления целей и плана") },
            ].map((row) => {
              const checked = Boolean(prefs[row.key]);
              return (
                <div
                  key={row.key}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "11px 14px",
                    borderRadius: 12,
                    border: "1px solid var(--wise-border)",
                    background: "var(--wise-surface)",
                    fontSize: 13.5,
                    fontWeight: 500,
                    color: "var(--wise-navy)",
                  }}
                >
                  <span>{row.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    className={`${styles.switchBtn} ${checked ? styles.switchBtnActive : ""}`}
                    onClick={() => setPrefs((p) => ({ ...p, [row.key]: !checked }))}
                  >
                    <span className={styles.switchThumb} />
                  </button>
                </div>
              );
            })}

            <div className={styles.formGroup} style={{ marginTop: 6 }}>
              <label>{tr("Digest Frequency", "Частота дайджеста")}</label>
              <WiseSelect
                value={prefs.digestFrequency || "DAILY"}
                onChange={(val) => setPrefs((p) => ({ ...p, digestFrequency: val }))}
                options={[
                  { value: "IMMEDIATE", label: tr("Immediate", "Мгновенно") },
                  { value: "DAILY", label: tr("Daily Digest", "Ежедневно") },
                  { value: "WEEKLY", label: tr("Weekly Digest", "Еженедельно") },
                ]}
              />
            </div>

            <div style={{ marginTop: 6 }}>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                {busy ? tr("Saving...", "Сохранение...") : tr("Save Preferences", "Сохранить настройки")}
              </button>
            </div>
          </form>
        </section>
      )}

      {showCompose && (
        <Modal
          title={tr("Send Announcement", "Новое объявление")}
          subtitle={tr(
            "Deliver a one-way notification to all students, a group, an individual student, or curators.",
            "Отправьте объявление всем студентам, группе, конкретному студенту или кураторам.",
          )}
          onClose={() => setShowCompose(false)}
          maxWidth={540}
        >
          <form onSubmit={handleSendBroadcast} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className={styles.formGroup}>
              <label>{tr("Recipients", "Получатели")}</label>
              <WiseSelect
                value={broadcastForm.recipientScope}
                onChange={(val) => setBroadcastForm((f) => ({ ...f, recipientScope: val }))}
                options={[
                  {
                    value: "ALL_STUDENTS",
                    label: isAdmin
                      ? tr("All Active Students", "Все активные студенты")
                      : tr("All My PRIMARY Students", "Все мои PRIMARY студенты"),
                  },
                  { value: "GROUP", label: tr("Student Group", "Группа студентов") },
                  { value: "INDIVIDUAL_STUDENT", label: tr("Individual Student", "Конкретный студент") },
                  ...(isAdmin
                    ? [{ value: "ALL_CURATORS", label: tr("All Active Curators", "Все активные кураторы") }]
                    : []),
                ]}
              />
            </div>

            {broadcastForm.recipientScope === "GROUP" && (
              <div className={styles.formGroup}>
                <label>{tr("Select Group *", "Выберите группу *")}</label>
                <WiseSelect
                  value={broadcastForm.targetGroupId}
                  onChange={(val) => setBroadcastForm((f) => ({ ...f, targetGroupId: val }))}
                  placeholder={tr("Select group", "Выберите группу")}
                  options={groups.map((g) => ({
                    value: g.id,
                    label: g.name,
                    sublabel: g.category || "General",
                  }))}
                />
              </div>
            )}

            {broadcastForm.recipientScope === "INDIVIDUAL_STUDENT" && (
              <div className={styles.formGroup}>
                <label>{tr("Select Student *", "Выберите студента *")}</label>
                <WiseSelect
                  value={broadcastForm.targetStudentId}
                  onChange={(val) => setBroadcastForm((f) => ({ ...f, targetStudentId: val }))}
                  placeholder={tr("Select student", "Выберите студента")}
                  options={students.map((s) => ({
                    value: s.id,
                    label: s.name,
                    sublabel: s.email,
                  }))}
                />
              </div>
            )}

            <div className={styles.formGroup}>
              <label>{tr("Title *", "Заголовок *")}</label>
              <input
                type="text"
                required
                value={broadcastForm.title}
                onChange={(e) => setBroadcastForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div className={styles.formGroup}>
              <label>{tr("Message *", "Сообщение *")}</label>
              <textarea
                rows={4}
                required
                value={broadcastForm.message}
                onChange={(e) => setBroadcastForm((f) => ({ ...f, message: e.target.value }))}
              />
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setShowCompose(false)}>
                {tr("Cancel", "Отмена")}
              </button>
              <button type="submit" className={styles.primaryButton} disabled={busy}>
                <Send size={14} /> {busy ? tr("Sending...", "Отправка...") : tr("Send Announcement", "Отправить")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
