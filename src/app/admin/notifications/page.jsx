"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  Send,
  CheckCheck,
  Search,
  Trash2,
  Check,
  Info,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";

const notificationTypes = [
  "Announcement",
  "Curator Feedback",
  "Assignment Update",
  "Deadline Reminder",
  "General Update",
];

export default function AdminNotificationsPage() {
  const {
    notifications,
    students,
    settings,
    metrics,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    sendNotification,
  } = useAdmin();

  const [typeFilter, setTypeFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState({
    title: "",
    message: "",
    type: "Announcement",
    recipientType: "All Students",
    recipientLabel: "All Active Students",
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      const matchesType =
        typeFilter === "All"
          ? true
          : typeFilter === "Unread"
            ? !n.read
            : n.type === typeFilter;
      const matchesSearch =
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.message.toLowerCase().includes(q) ||
        n.recipientLabel.toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [notifications, typeFilter, search]);

  function handleRecipientTypeChange(nextType) {
    const nextLabel =
      nextType === "All Students"
        ? "All Active Students"
        : nextType === "All Curators"
          ? "All Active Curators"
          : nextType === "Group"
            ? settings.groups[0]?.name || "US STEM Honors"
            : students.find((s) => s.status === "Active")?.name || "";
    setForm((p) => ({
      ...p,
      recipientType: nextType,
      recipientLabel: nextLabel,
    }));
  }

  function handleSend(e) {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) return;
    sendNotification(form);
    setForm({
      title: "",
      message: "",
      type: "Announcement",
      recipientType: "All Students",
      recipientLabel: "All Active Students",
    });
    setShowComposeModal(false);
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            DISPATCH &amp; READ RECEIPTS
          </div>
          <h1>Notifications</h1>
          <p>
            Send one-way announcements, reminders, and updates. Track recipient
            read status and read counts.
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
            Create notification
          </button>
        </div>
      </section>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "11px 16px",
          marginBottom: 18,
          borderRadius: 11,
          border: "1px solid #d9e6ff",
          background: "#f5f8ff",
          color: "#27364b",
          fontSize: 12.5,
        }}
      >
        <Info size={16} color="#1769ea" />
        <span>
          Notifications are one-way broadcasts: students can mark messages as
          read in their workspace, without replying.
        </span>
      </div>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Unread", ...notificationTypes].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`${styles.filterPill} ${
                  typeFilter === tab ? styles.filterPillActive : ""
                }`}
                onClick={() => setTypeFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder="Search title, recipient..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Bell size={30} />
            <h3>No notifications found</h3>
            <p>Adjust filters or create a new notification.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Notification</th>
                  <th>Type</th>
                  <th>Recipients</th>
                  <th>Read Count</th>
                  <th>Read Status</th>
                  <th>Sent At</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const pct = Math.round(
                    (item.readCount / (item.totalRecipients || 1)) * 100,
                  );
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{item.title}</strong>
                          <span>{item.message}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`${styles.badge} ${styles.badgeBlue}`}>
                          {item.type}
                        </span>
                      </td>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{item.recipientLabel}</strong>
                          <span>{item.recipientType}</span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {item.readCount}/{item.totalRecipients}
                          </span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge value={item.status} />
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>{item.sentAt}</td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() =>
                              markNotificationRead(item.id, !item.read)
                            }
                          >
                            <Check size={13} />
                            {item.read ? "Unread" : "Mark read"}
                          </button>
                          <button
                            type="button"
                            className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                            title="Delete notification"
                            onClick={() => setDeleteConfirm(item)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showComposeModal && (
        <Modal
          title="Create Notification"
          subtitle="Choose notification type, target audience, and message content."
          onClose={() => setShowComposeModal(false)}
        >
          <form onSubmit={handleSend}>
            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="e.g. Fall 2027 Essay Deadline Reminder"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Notification Type</label>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, type: e.target.value }))
                  }
                >
                  {notificationTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Recipients</label>
                <select
                  value={form.recipientType}
                  onChange={(e) => handleRecipientTypeChange(e.target.value)}
                >
                  <option value="All Students">All Students</option>
                  <option value="Group">Group</option>
                  <option value="Individual Student">Individual Student</option>
                  <option value="All Curators">All Curators</option>
                </select>
              </div>
            </div>

            {(form.recipientType === "Group" ||
              form.recipientType === "Individual Student") && (
              <div className={styles.formField}>
                <label>
                  Select{" "}
                  {form.recipientType === "Group" ? "Group" : "Student"}
                </label>
                <select
                  value={form.recipientLabel}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, recipientLabel: e.target.value }))
                  }
                >
                  {form.recipientType === "Group"
                    ? settings.groups.map((g) => (
                        <option key={g.id} value={g.name}>
                          {g.name}
                        </option>
                      ))
                    : students
                        .filter((s) => s.status === "Active")
                        .map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                </select>
              </div>
            )}

            <div className={styles.formField}>
              <label>Message *</label>
              <textarea
                required
                value={form.message}
                onChange={(e) =>
                  setForm((p) => ({ ...p, message: e.target.value }))
                }
                placeholder="Write clear, actionable notification content..."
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
                Send notification
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteConfirm && (
        <ConfirmDialog
          title="Delete Notification?"
          message={`Remove "${deleteConfirm.title}" from the sent notifications log?`}
          confirmLabel="Delete"
          danger
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={() => {
            deleteNotification(deleteConfirm.id);
            setDeleteConfirm(null);
          }}
        />
      )}
    </div>
  );
}
