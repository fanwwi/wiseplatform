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
import { useLanguage } from "../../../i18n/LanguageContext";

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
  const { tr, translateStatus } = useLanguage();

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
              {tr("Dashboard", "Главная")}
            </Link>
            <span className={styles.breadcrumbDivider}>/</span>
            <span className={styles.currentBreadcrumb}>{tr("Notifications", "Уведомления")}</span>
          </div>

          <section className={styles.pageHeading}>
            <div>
              <div className={styles.titleRow}>
                <h1>{tr("Notifications & Updates", "Уведомления и обновления")}</h1>
                {unreadCount > 0 && (
                  <span className={styles.unreadBadge}>{unreadCount}</span>
                )}
              </div>
              <p>
                {tr(
                  "One-way updates about new assignments, goals, deadlines, and curator feedback.",
                  "Лента обновлений по новым заданиям, целям, дедлайнам и комментариям куратора.",
                )}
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
                {tr("Mark all as read", "Прочитать все")}
              </button>
            )}
          </section>

          <section className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.blue}`}>
                <MessageSquare size={21} />
              </div>
              <div>
                <span>{tr("Total notifications", "Всего уведомлений")}</span>
                <strong>{studentNotifications.length}</strong>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.orange}`}>
                <Bell size={21} />
              </div>
              <div>
                <span>{tr("Unread", "Непрочитано")}</span>
                <strong>{unreadCount}</strong>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={`${styles.statIcon} ${styles.green}`}>
                <CheckCircle2 size={21} />
              </div>
              <div>
                <span>{tr("Read", "Прочитано")}</span>
                <strong>{readCount}</strong>
              </div>
            </div>
          </section>

          <section className={styles.messagesSection}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>{tr("Your notifications", "Ваши уведомления")}</h2>
                <p>{tr("Click any notification action to open the related task, goal, or deadline.", "Нажмите на уведомление, чтобы перейти к нужному заданию, цели или дедлайну.")}</p>
              </div>
              <span className={styles.resultCount}>
                {filteredMessages.length} {tr("notifications", "уведомлений")}
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.searchBox}>
                <Search size={18} />
                <input
                  type="search"
                  placeholder={tr("Search notifications...", "Поиск уведомлений...")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <select
                aria-label={tr("Filter by event type", "Фильтр по типу события")}
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className={styles.eventSelect}
              >
                <option value="All">{tr("All Event Types", "Все типы событий")}</option>
                {notificationEventTypes.map((ev) => (
                  <option key={ev} value={ev}>
                    {translateStatus(ev)}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.filterList}>
              {[
                { id: "all", label: tr("All notifications", "Все уведомления") },
                { id: "unread", label: tr("Unread", "Непрочитанные") },
                { id: "read", label: tr("Read", "Прочитанные") },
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
                              {translateStatus(config.label)}
                            </span>

                            {!message.read && (
                              <span className={styles.newBadge}>{tr("Unread", "Новое")}</span>
                            )}
                          </div>

                          <h3>{message.title}</h3>
                          <p>{message.message}</p>

                          <div className={styles.messageFooter}>
                            <span className={styles.curator}>
                              <span className={styles.curatorAvatar}>W</span>
                              {tr("WISE Platform", "Платформа WISE")}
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
                          {tr("Open", "Открыть")}
                          <ArrowUpRight size={14} />
                        </Link>

                        {message.read ? (
                          <span className={styles.readStatus}>
                            <CheckCircle2 size={16} />
                            {tr("Read", "Прочитано")}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={styles.seenButton}
                            onClick={() => markNotificationRead(message.id, true)}
                          >
                            <Check size={16} />
                            {tr("Mark as read", "Прочитано")}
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
                  <h3>{tr("No notifications found", "Уведомления не найдены")}</h3>
                  <p>
                    {tr(
                      "There are no notifications matching your search or selected filter.",
                      "По вашему запросу и фильтрам уведомлений не найдено.",
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setActiveFilter("all");
                      setEventFilter("All");
                    }}
                  >
                    {tr("Clear filters", "Сбросить фильтры")}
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
              <h3>{tr("Read-only notifications", "Уведомления только для чтения")}</h3>
              <p>
                {tr(
                  "Notifications provide real-time updates from your curator and administrators. Students can read and mark notifications as read, without replying directly here.",
                  "Уведомления информируют вас о событиях от куратора и администрации. Вы можете читать их и отмечать как прочитанные.",
                )}
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
