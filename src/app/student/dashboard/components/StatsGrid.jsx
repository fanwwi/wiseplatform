import { CheckCircle2, Clock3, RotateCcw, AlertCircle } from "lucide-react";
import styles from "../Dashboard.module.css";

const stats = [
  {
    label: "Completed",
    value: 18,
    description: "Successfully finished",
    icon: CheckCircle2,
    color: "green",
  },
  {
    label: "Pending review",
    value: 4,
    description: "Waiting for curator",
    icon: Clock3,
    color: "blue",
  },
  {
    label: "Needs revision",
    value: 2,
    description: "Requires your attention",
    icon: RotateCcw,
    color: "orange",
  },
  {
    label: "Overdue",
    value: 3,
    description: "Past the deadline",
    icon: AlertCircle,
    color: "red",
  },
];

export default function StatsGrid() {
  return (
    <section className={styles.statsGrid}>
      {stats.map((stat) => {
        const Icon = stat.icon;

        return (
          <article key={stat.label} className={styles.statCard}>
            <div className={styles.statTop}>
              <span>{stat.label}</span>
              <div className={`${styles.statIcon} ${styles[stat.color]}`}>
                <Icon size={19} />
              </div>
            </div>

            <strong className={styles.statValue}>{stat.value}</strong>

            <span className={styles.statDescription}>{stat.description}</span>
          </article>
        );
      })}
    </section>
  );
}
