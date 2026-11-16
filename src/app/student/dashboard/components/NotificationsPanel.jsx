import Link from "next/link";
import {
  MessageSquare,
  CalendarClock,
  FileCheck2,
  ArrowRight,
} from "lucide-react";
import styles from "../Dashboard.module.css";

const notifications = [
  {
    title: "New curator feedback",
    description: "Your essay has been reviewed. Check the comments.",
    time: "Today · 10:42",
    icon: MessageSquare,
    unread: true,
  },
  {
    title: "Upcoming deadline",
    description: "Personal Statement Draft is due soon.",
    time: "Yesterday · 16:20",
    icon: CalendarClock,
    unread: true,
  },
  {
    title: "Assignment reviewed",
    description: "Your activities list has been approved.",
    time: "Nov 13 · 12:05",
    icon: FileCheck2,
    unread: false,
  },
];

export default function NotificationsPanel() {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2>Notifications</h2>
          <p>Recent updates from WISE.</p>
        </div>

        <Link href="/student/notifications" className={styles.viewLink}>
          <ArrowRight size={17} />
        </Link>
      </div>

      <div className={styles.notificationsList}>
        {notifications.map((item) => {
          const Icon = item.icon;

          return (
            <Link
              href="/student/notifications"
              className={styles.notificationItem}
              key={item.title}
            >
              <div className={styles.notificationIcon}>
                <Icon size={18} />
              </div>

              <div className={styles.notificationContent}>
                <div className={styles.notificationTitle}>
                  <strong>{item.title}</strong>
                  {item.unread && <span className={styles.unreadDot} />}
                </div>

                <p>{item.description}</p>
                <span>{item.time}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
