"use client";

import { useMemo, useState } from "react";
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
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Messages.module.css";

const initialMessages = [
  {
    id: 1,
    title: "Please revise your personal statement",
    message:
      "Your personal statement needs a little more work. Please focus on making your motivation clearer and add specific examples that demonstrate your interest in your chosen major. Avoid repeating information already included in your activities section.",
    type: "feedback",
    curator: "Your Curator",
    date: "Nov 16, 2026",
    time: "14:30",
    read: false,
  },
  {
    id: 2,
    title: "Application deadline reminder",
    message:
      "Please remember that your upcoming application deadline is approaching. Make sure all required documents are prepared, your essays are reviewed, and your application information is accurate before submission.",
    type: "reminder",
    curator: "Your Curator",
    date: "Nov 15, 2026",
    time: "10:15",
    read: false,
  },
  {
    id: 3,
    title: "Update your university list",
    message:
      "Please review your university list and make sure that every institution matches your academic interests, financial aid requirements, and application strategy. Let me know if any university should be added or removed during our next meeting.",
    type: "notice",
    curator: "Your Curator",
    date: "Nov 13, 2026",
    time: "16:45",
    read: true,
  },
  {
    id: 4,
    title: "Great progress on your application!",
    message:
      "Your application profile is coming together nicely. Your extracurricular activities are well structured. Keep working on your essays and make sure your achievements are presented with clear results and impact.",
    type: "feedback",
    curator: "Your Curator",
    date: "Nov 11, 2026",
    time: "12:00",
    read: true,
  },
  {
    id: 5,
    title: "Documents required",
    message:
      "Please make sure your latest academic transcript and English language test results are uploaded to your profile. Check that all documents are readable and that your personal information is consistent across them.",
    type: "important",
    curator: "Your Curator",
    date: "Nov 9, 2026",
    time: "09:20",
    read: true,
  },
  {
    id: 6,
    title: "Upcoming mentoring session",
    message:
      "Your next mentoring session is coming up. Please prepare your questions about university selection, application deadlines, and your current essay drafts so we can use the session effectively.",
    type: "reminder",
    curator: "Your Curator",
    date: "Nov 7, 2026",
    time: "11:40",
    read: true,
  },
];

const filters = [
  { id: "all", label: "All messages" },
  { id: "unread", label: "Unread" },
  { id: "read", label: "Read" },
];

const typeConfig = {
  feedback: {
    label: "Feedback",
    icon: ClipboardList,
    className: "feedback",
  },
  reminder: {
    label: "Reminder",
    icon: CalendarDays,
    className: "reminder",
  },
  notice: {
    label: "Notice",
    icon: Info,
    className: "notice",
  },
  important: {
    label: "Important",
    icon: AlertCircle,
    className: "important",
  },
};

export default function MessagesPage() {
  const [messages, setMessages] = useState(initialMessages);
  const [activeFilter, setActiveFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const unreadCount = messages.filter((message) => !message.read).length;
  const readCount = messages.filter((message) => message.read).length;

  const filteredMessages = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return messages.filter((message) => {
      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "unread" && !message.read) ||
        (activeFilter === "read" && message.read);

      const matchesSearch =
        !query ||
        message.title.toLowerCase().includes(query) ||
        message.message.toLowerCase().includes(query) ||
        message.curator.toLowerCase().includes(query);

      return matchesFilter && matchesSearch;
    });
  }, [messages, activeFilter, searchQuery]);

  function markAsRead(id) {
    setMessages((prev) =>
      prev.map((message) =>
        message.id === id ? { ...message, read: true } : message,
      ),
    );
  }

  function markAllAsRead() {
    setMessages((prev) => prev.map((message) => ({ ...message, read: true })));
  }

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar />

      <main className={styles.mainArea}>
        <div className={styles.page}>
          <div className={styles.breadcrumb}>
            <span>Dashboard</span>
            <span className={styles.breadcrumbDivider}>/</span>
            <span className={styles.currentBreadcrumb}>Messages and Notifications</span>
          </div>

          <section className={styles.pageHeading}>
            <div>
              <div className={styles.titleRow}>
                <h1>Messages and Notifications</h1>
                {unreadCount > 0 && (
                  <span className={styles.unreadBadge}>{unreadCount}</span>
                )}
              </div>
              <p>
                Important updates, feedback and reminders from your curator.
              </p>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                className={styles.markAllButton}
                onClick={markAllAsRead}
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
                <span>Total messages</span>
                <strong>{messages.length}</strong>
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
                <h2>Your messages and notifications</h2>
                <p>Messages and updates shared by your curator.</p>
              </div>
              <span className={styles.resultCount}>
                {filteredMessages.length} messages
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.searchBox}>
                <Search size={18} />
                <input
                  type="search"
                  placeholder="Search messages..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className={styles.filterList}>
              {filters.map((filter) => (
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
                  const config = typeConfig[message.type];
                  const TypeIcon = config.icon;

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
                              <span className={styles.newBadge}>New</span>
                            )}
                          </div>

                          <h3>{message.title}</h3>
                          <p>{message.message}</p>

                          <div className={styles.messageFooter}>
                            <span className={styles.curator}>
                              <span className={styles.curatorAvatar}>C</span>
                              {message.curator}
                            </span>

                            <span className={styles.messageDate}>
                              <Clock3 size={14} />
                              {message.date} · {message.time}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className={styles.messageActions}>
                        {message.read ? (
                          <span className={styles.readStatus}>
                            <CheckCircle2 size={16} />
                            Seen
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={styles.seenButton}
                            onClick={() => markAsRead(message.id)}
                          >
                            <Check size={16} />
                            Mark as seen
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
                  <h3>No messages found</h3>
                  <p>
                    There are no messages matching your search or selected
                    filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveFilter("all");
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
              <h3>Messages from your curator</h3>
              <p>
                This section is for important updates and feedback from your
                curator. You can mark messages as seen once you have reviewed
                them. For questions, contact your curator through your
                designated communication channel.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
