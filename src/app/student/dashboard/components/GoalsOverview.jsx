import Link from "next/link";
import { ArrowRight, Check, Clock3 } from "lucide-react";
import styles from "../Dashboard.module.css";

const goals = [
  {
    title: "Define academic direction",
    description: "Identify your interests and intended major",
    status: "completed",
    label: "Completed",
  },
  {
    title: "Build your extracurricular profile",
    description: "Develop activities, projects and achievements",
    status: "completed",
    label: "Completed",
  },
  {
    title: "Prepare for standardized tests",
    description: "Reach your target SAT and IELTS scores",
    status: "progress",
    label: "In progress",
  },
  {
    title: "Build your university list",
    description: "Research and select target universities",
    status: "progress",
    label: "In progress",
  },
  {
    title: "Prepare application essays",
    description: "Personal Statement and supplemental essays",
    status: "upcoming",
    label: "Upcoming",
  },
];

export default function GoalsOverview() {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2>Goals & plan</h2>
          <p>Your major admissions milestones.</p>
        </div>

        <Link href="/student/profile?tab=goals" className={styles.viewLink}>
          View all <ArrowRight size={15} />
        </Link>
      </div>

      <div className={styles.goalsList}>
        {goals.map((goal, index) => (
          <div className={styles.goalItem} key={goal.title}>
            <div className={`${styles.goalMarker} ${styles[goal.status]}`}>
              {goal.status === "completed" ? (
                <Check size={15} />
              ) : goal.status === "progress" ? (
                <Clock3 size={15} />
              ) : (
                index + 1
              )}
            </div>

            <div className={styles.goalContent}>
              <div className={styles.goalTitleRow}>
                <strong>{goal.title}</strong>
                <span className={`${styles.goalStatus} ${styles[goal.status]}`}>
                  {goal.label}
                </span>
              </div>

              <p>{goal.description}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
