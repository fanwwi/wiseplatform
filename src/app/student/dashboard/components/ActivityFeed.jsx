import Link from "next/link";
import { ArrowRight, CheckCircle2, Upload, MessageSquare } from "lucide-react";
import styles from "../Dashboard.module.css";

const activities = [
  {
    title: "Assignment submitted",
    description: "Extracurricular Activities List",
    time: "Today · 09:30",
    icon: Upload,
  },
  {
    title: "Feedback received",
    description: "Academic Interests Reflection",
    time: "Yesterday · 14:15",
    icon: MessageSquare,
  },
  {
    title: "Goal completed",
    description: "Define academic direction",
    time: "Nov 12 · 11:20",
    icon: CheckCircle2,
  },
];

export default function ActivityFeed() {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2>Recent activity</h2>
          <p>Your latest account updates.</p>
        </div>

        <Link href="/student/profile?tab=activity" className={styles.viewLink}>
          <ArrowRight size={17} />
        </Link>
      </div>

      <div className={styles.activityList}>
        {activities.map((item) => {
          const Icon = item.icon;

          return (
            <div className={styles.activityItem} key={item.title}>
              <div className={styles.activityIcon}>
                <Icon size={16} />
              </div>

              <div className={styles.activityContent}>
                <strong>{item.title}</strong>
                <span>{item.description}</span>
                <small>{item.time}</small>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
