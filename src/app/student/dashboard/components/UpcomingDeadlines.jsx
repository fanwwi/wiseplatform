import Link from "next/link";
import { ArrowRight, CalendarDays, Clock3 } from "lucide-react";
import styles from "../Dashboard.module.css";

const deadlines = [
  {
    day: "18",
    month: "NOV",
    title: "Personal Statement Draft",
    category: "Essay writing",
    remaining: "2 days left",
    urgent: true,
  },
  {
    day: "24",
    month: "NOV",
    title: "University Research",
    category: "Research",
    remaining: "8 days left",
    urgent: false,
  },
  {
    day: "29",
    month: "NOV",
    title: "Extracurricular Profile",
    category: "Profile development",
    remaining: "13 days left",
    urgent: false,
  },
];

export default function UpcomingDeadlines() {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2>Upcoming deadlines</h2>
          <p>Stay on track with your schedule.</p>
        </div>

        <Link href="/student/profile?tab=deadlines" className={styles.viewLink}>
          View calendar <ArrowRight size={15} />
        </Link>
      </div>

      <div className={styles.deadlinesList}>
        {deadlines.map((item) => (
          <div className={styles.deadlineItem} key={item.title}>
            <div className={styles.dateBox}>
              <strong>{item.day}</strong>
              <span>{item.month}</span>
            </div>

            <div className={styles.deadlineContent}>
              <strong>{item.title}</strong>
              <span>{item.category}</span>
            </div>

            <span
              className={item.urgent ? styles.urgentTime : styles.normalTime}
            >
              <Clock3 size={14} />
              {item.remaining}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
