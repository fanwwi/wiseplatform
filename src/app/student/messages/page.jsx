"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Bell,
  AlertCircle,
  Info,
  CheckCircle2,
  Check,
  Clock3,
  Search,
  Inbox,
  ClipboardList,
  CalendarDays,
  CheckCheck,
  ArrowUpRight,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Messages.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { notificationEventTypes } from "../../admin/data/mockAdminData";

const typeConfig = {
  "New Feedback": { label: "New Feedback", icon: ClipboardList, className: "feedback" },
  "Submission Approved": { label: "Submission Approved", icon: CheckCircle2, className: "notice" },
  "Revision Required": { label: "Revision Required", icon: AlertCircle, className: "important" },
  "New Assignment": { label: "New Assignment", icon: ClipboardList, className: "feedback" },
  "New Goal": { label: "New Goal", icon: Info, className: "notice" },
  "Deadline Changed": { label: "Deadline Changed", icon: CalendarDays, className: "reminder" },
  "Deadline Reminder": { label: "Deadline Reminder", icon: CalendarDays, className: "reminder" },
  Overdue: { label: "Overdue", icon: AlertCircle, className: "important" },
  "New Plan Version": { label: "New Plan Version", icon: Info, className: "notice" },
};

export default function MessagesPage() {
  const {
    notifications,
    students,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAdmin();

  const student = students.find((s) => s.id === "stu-1") || students[0];
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState("all");
  const [eventFilter, setEventFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const studentNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (n.targetRole === "Curator" || n.targetRole === "Admin") return false;
      if (n.targetRole === "All" || n.recipientType === "All Students") return true;
      if (n.recipientType === "Group") return n.recipientLabel === student?.group;
      return n.studentId === student?.id || n.recipientLabel === student?.name;
    });
  }, [notifications, student]);

  const unreadCount = studentNotifications.filter((n) => !n.read).length;
  const readCount = studentNotifications.filter((n) => n.read).length;

  const filteredMessages = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return studentNotifications.filter((message) => {
      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "unread" && !message.read) ||
        (activeFilter === "read" && message.read);

      const matchesEvent =
        eventFilter === "All" || message.type === eventFilter;

      const matchesSearch =
        !query ||
        message.title.toLowerCase().includes(query) ||
        message.message.toLowerCase().includes(query) ||
        message.type.toLowerCase().includes(query);

      return matchesFilter && matchesEvent && matchesSearch;
    });
  }, [studentNotifications, activeFilter, eventFilter, searchQuery]);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <Link href="/student/dashboard" style={{ color: "inherit", textDecoration: "none" }}>
              Dashboard
            </Link>
            <span className={styles.breadcrumbDivider}>/</span>
            <span className={styles.currentBreadcrumb}>Notifications</span>
          </div>

          <section className={styles.pageHeading}>
            <div>
              <div className={styles.titleRow}>
                <h1>Notifications &amp; Updates</h1>
                {unreadCount > 0 && (
                  <span className={styles.unreadBadge}>{unreadCount}</span>
                )}
              </div>
              <p>
                One-way updates about new assignments, goals, deadlines, and
                curator feedback.
              </p>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                className={styles.markAllButton}
                onClick={() =>
                  markAllNotificationsRead((n) =>
                    studentNotifications.some((sn) => sn.id === n.id),
                  )
                }
              >
                <CheckCheck size={17} />
                Mark all as read
              </button>
            )}
          </section>

          <section className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.blue}`}>
                <MessageSquare size={21} />
              </div>
              <div>
                <span>Total notifications</span>
                <strong>{studentNotifications.length}</strong>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.orange}`}>
                <Bell size={21} />
              </div>
              <div>
                <span>Unread</span>
                <strong>{unreadCount}</strong>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.green}`}>
                <CheckCircle2 size={21} />
              </div>
              <div>
                <span>Read</span>
                <strong>{readCount}</strong>
              </div>
            </div>
          </section>

          <section className={styles.messagesSection}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Your notifications</h2>
                <p>Click any notification action to open the related task, goal, or deadline.</p>
              </div>
              <span className={styles.resultCount}>
                {filteredMessages.length} notifications
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.searchBox}>
                <Search size={18} />
                <input
                  type="search"
                  placeholder="Search notifications..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <select
                aria-label="Filter by event type"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                style={{
                  height: 40,
                  padding: "0 12px",
                  borderRadius: 10,
                  border: "1px solid #e2e8f0",
                  fontSize: 13,
                  background: "#fff",
                  color: "#27364b",
                }}
              >
                <option value="All">All Event Types</option>
                {notificationEventTypes.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.filterList}>
              {[
                { id: "all", label: "All notifications" },
                { id: "unread", label: "Unread" },
                { id: "read", label: "Read" },
              ].map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  className={`${styles.filterButton} ${
                    activeFilter === filter.id ? styles.filterActive : ""
                  }`}
                  onClick={() => setActiveFilter(filter.id)}
                >
                  {filter.label}
                  {filter.id === "unread" && unreadCount > 0 && (
                    <span className={styles.filterCount}>{unreadCount}</span>
                  )}
                </button>
              ))}
            </div>

            <div className={styles.messageList}>
              {filteredMessages.length > 0 ? (
                filteredMessages.map((message) => {
                  const config = typeConfig[message.type] || {
                    label: message.type,
                    icon: Info,
                    className: "notice",
                  };
                  const TypeIcon = config.icon;
                  const targetUrl =
                    message.targetHref ||
                    (message.relatedType === "assignment"
                      ? "/student/assignments"
                      : message.relatedType === "goal" ||
                          message.relatedType === "plan"
                        ? "/student/profile?tab=goals"
                        : message.relatedType === "deadline"
                          ? "/student/profile?tab=deadlines"
                          : "/student");

                  return (
                    <article
                      key={message.id}
                      className={`${styles.messageCard} ${
                        !message.read ? styles.unreadCard : ""
                      }`}
                    >
                      <div className={styles.messageMain}>
                        <div
                          className={`${styles.messageIcon} ${
                            styles[config.className]
                          }`}
                        >
                          <TypeIcon size={21} />
                        </div>

                        <div className={styles.messageContent}>
                          <div className={styles.messageMeta}>
                            <span
                              className={`${styles.typeBadge} ${
                                styles[config.className]
                              }`}
                            >
                              {config.label}
                            </span>

                            {!message.read && (
                              <span className={styles.newBadge}>Unread</span>
                            )}
                          </div>

                          <h3>{message.title}</h3>
                          <p>{message.message}</p>

                          <div className={styles.messageFooter}>
                            <span className={styles.curator}>
                              <span className={styles.curatorAvatar}>W</span>
                              WISE Platform
                            </span>

                            <span className={styles.messageDate}>
                              <Clock3 size={14} />
                              {message.sentAt}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div
                        className={styles.messageActions}
                        style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
                      >
                        <Link
                          href={targetUrl}
                          className={styles.seenButton}
                          style={{ textDecoration: "none" }}
                          onClick={() => markNotificationRead(message.id, true)}
                        >
                          Open
                          <ArrowUpRight size={14} />
                        </Link>

                        {message.read ? (
                          <span className={styles.readStatus}>
                            <CheckCircle2 size={16} />
                            Read
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={styles.seenButton}
                            onClick={() => markNotificationRead(message.id, true)}
                          >
                            <Check size={16} />
                            Mark as read
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>
                    <Inbox size={28} />
                  </div>
                  <h3>No notifications found</h3>
                  <p>
                    There are no notifications matching your search or selected
                    filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveFilter("all");
                      setEventFilter("All");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className={styles.infoBanner}>
            <div className={styles.infoIcon}>
              <Info size={21} />
            </div>
            <div>
              <h3>Read-only notifications</h3>
              <p>
                Notifications provide real-time updates from your curator and
                administrators. Students can read and mark notifications as read,
                without replying directly here.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
