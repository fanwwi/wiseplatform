"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Check, ArrowUpRight, Search } from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

export default function CuratorNotificationsPage() {
  const {
    currentCurator,
    students,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");

  const myStudentIds = useMemo(
    () =>
      new Set(
        students
          .filter((s) => s.curatorId === currentCurator?.id)
          .map((s) => s.id),
      ),
    [students, currentCurator],
  );

  const curatorNotifications = useMemo(
    () =>
      notifications.filter(
        (n) =>
          n.targetRole === "Curator" ||
          n.curatorId === currentCurator?.id ||
          (n.studentId && myStudentIds.has(n.studentId)),
      ),
    [notifications, currentCurator, myStudentIds],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return curatorNotifications.filter((n) => {
      const matchesFilter =
        filter === "All"
          ? true
          : filter === "Unread"
            ? !n.read
            : n.type === filter;
      const matchesSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [curatorNotifications, filter, search]);

  const unreadCount = curatorNotifications.filter((n) => !n.read).length;

  if (!currentCurator) return null;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("CURATOR ALERTS", "ОПОВЕЩЕНИЯ КУРАТОРА")}
          </div>
          <h1>{tr("Notifications", "Уведомления")}</h1>
          <p>
            {tr(
              "Submissions, overdue escalations, and deadline updates for your assigned students.",
              "Новые сдачи, эскалации просрочек и переносы сроков по вашим студентам.",
            )}
          </p>
        </div>

        <button
          type="button"
          className={styles.secondaryButton}
          disabled={unreadCount === 0}
          onClick={() =>
            markAllNotificationsRead((n) =>
              curatorNotifications.some((cn) => cn.id === n.id),
            )
          }
        >
          <CheckCheck size={15} />
          {tr("Mark All as Read", "Прочитать все")}
        </button>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Unread", "New Feedback", "Overdue", "Deadline Changed"].map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.filterPill} ${
                    filter === tab ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setFilter(tab)}
                >
                  {translateStatus(tab)}
                </button>
              ),
            )}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder={tr("Search notifications...", "Поиск уведомлений...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Bell size={28} />
            <h3>{tr("No notifications", "Уведомлений нет")}</h3>
          </div>
        ) : (
          <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            {filtered.map((n) => {
              const targetUrl = n.studentId
                ? `/curator/students/${n.studentId}`
                : "/curator/assignments";
              return (
                <div
                  key={n.id}
                  className={styles.listRow}
                  style={{
                    background: n.read ? "#fff" : "#f5f9ff",
                    borderColor: n.read ? "#e8edf5" : "#cfe0ff",
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {!n.read && (
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            background: "#1769ea",
                          }}
                        />
                      )}
                      <strong style={{ fontSize: 13.5, color: "#172b4d" }}>
                        {n.title}
                      </strong>
                      <StatusBadge value={n.type} />
                    </div>
                    <p style={{ margin: "4px 0", fontSize: 12.5, color: "#475569" }}>
                      {n.message}
                    </p>
                    <small style={{ color: "#94a3b8" }}>{n.sentAt}</small>
                  </div>

                  <div className={styles.rowActions}>
                    <Link
                      href={targetUrl}
                      className={styles.smallButton}
                      onClick={() => markNotificationRead(n.id, true)}
                    >
                      {tr("Open", "Открыть")}
                      <ArrowUpRight size={13} />
                    </Link>
                    {!n.read && (
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => markNotificationRead(n.id, true)}
                      >
                        <Check size={13} />
                        {tr("Mark Read", "Прочитано")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
