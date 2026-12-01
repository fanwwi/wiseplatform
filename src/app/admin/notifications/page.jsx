"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  AlertCircle,
  ClipboardList,
  Info,
  CheckCheck,
  Check,
  Send,
  Trash2,
  Search,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

export default function AdminNotificationsPage() {
  const {
    notifications,
    metrics,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    sendNotification,
  } = useAdmin();

  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [form, setForm] = useState({
    title: "",
    message: "",
    type: "system",
    target: "All Students",
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      const matchesFilter =
        filter === "all"
          ? true
          : filter === "unread"
            ? !n.read
            : n.type === filter;
      const matchesSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q) ||
        n.target.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [notifications, filter, search]);

  function handleSend(e) {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) return;
    sendNotification(form);
    setForm({
      title: "",
      message: "",
      type: "system",
      target: "All Students",
    });
    setShowComposeModal(false);
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            ALERTS &amp; BROADCASTS
          </div>
          <h1>Notifications</h1>
          <p>
            Review system escalations, assignment alerts, and broadcast
            announcements.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={markAllNotificationsRead}
            disabled={metrics.unreadNotificationsCount === 0}
          >
            <CheckCheck size={16} />
            Mark all read
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setShowComposeModal(true)}
          >
            <Send size={15} />
            Send announcement
          </button>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              { id: "all", label: "All" },
              {
                id: "unread",
                label: `Unread (${metrics.unreadNotificationsCount})`,
              },
              { id: "urgent", label: "Urgent" },
              { id: "assignment", label: "Assignments" },
              { id: "system", label: "System" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`${styles.filterPill} ${
                  filter === tab.id ? styles.filterPillActive : ""
                }`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder="Search notifications..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Bell size={30} />
            <h3>No notifications here</h3>
            <p>You&apos;re all caught up on alerts and announcements.</p>
          </div>
        ) : (
          <div style={{ padding: "6px 22px" }}>
            <div className={styles.listStack}>
              {filtered.map((item) => {
                const Icon =
                  item.type === "urgent"
                    ? AlertCircle
                    : item.type === "assignment"
                      ? ClipboardList
                      : Info;
                const badgeClass =
                  item.type === "urgent"
                    ? styles.badgeDanger
                    : item.type === "assignment"
                      ? styles.badgeBlue
                      : styles.badgeMuted;

                return (
                  <div
                    className={styles.listRow}
                    key={item.id}
                    style={{
                      padding: "16px 0",
                      opacity: item.read ? 0.78 : 1,
                      alignItems: "flex-start",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 13,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <div
                        className={`${styles.statIcon} ${
                          item.type === "urgent"
                            ? styles.danger
                            : item.type === "assignment"
                              ? styles.primary
                              : styles.neutral
                        }`}
                        style={{ width: 38, height: 38 }}
                      >
                        <Icon size={18} />
                      </div>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                            marginBottom: 4,
                          }}
                        >
                          {!item.read && (
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: "50%",
                                background: "#1769ea",
                              }}
                            />
                          )}
                          <strong style={{ color: "#172b4d", fontSize: 14 }}>
                            {item.title}
                          </strong>
                          <span className={`${styles.badge} ${badgeClass}`}>
                            {item.type}
                          </span>
                        </div>

                        <p
                          style={{
                            margin: "0 0 6px",
                            color: "#52637a",
                            fontSize: 13,
                            lineHeight: 1.5,
                          }}
                        >
                          {item.message}
                        </p>

                        <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
                          Target: {item.target} · {item.timestamp}
                        </span>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() =>
                          markNotificationRead(item.id, !item.read)
                        }
                      >
                        <Check size={13} />
                        {item.read ? "Mark unread" : "Mark read"}
                      </button>
                      <button
                        type="button"
                        className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                        aria-label="Delete notification"
                        onClick={() => deleteNotification(item.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {showComposeModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowComposeModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleSend}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Send Announcement</h2>
                <p>Dispatch an alert to students, curators, or admin logs.</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowComposeModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="e.g. Fall 2027 Early Action Reminder"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Audience</label>
                <select
                  value={form.target}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, target: e.target.value }))
                  }
                >
                  <option value="All Students">All Students</option>
                  <option value="All Curators">All Curators</option>
                  <option value="Unassigned Students">
                    Unassigned Students
                  </option>
                  <option value="Admin">Admin Team</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label>Priority Type</label>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, type: e.target.value }))
                  }
                >
                  <option value="system">System Notice</option>
                  <option value="urgent">Urgent Alert</option>
                  <option value="assignment">Assignment Update</option>
                </select>
              </div>
            </div>

            <div className={styles.formField}>
              <label>Message *</label>
              <textarea
                required
                value={form.message}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, message: e.target.value }))
                }
                placeholder="Enter announcement details..."
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowComposeModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                <Send size={15} />
                Send now
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
