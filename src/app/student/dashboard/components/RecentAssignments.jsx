import Link from "next/link";
import {
  ArrowRight,
  FileText,
  Clock3,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import styles from "../Dashboard.module.css";

const assignments = [
  {
    title: "Personal Statement Draft",
    category: "Essay writing",
    date: "Due Nov 18",
    status: "In progress",
    type: "progress",
  },
  {
    title: "Extracurricular Activities List",
    category: "Profile development",
    date: "Submitted Nov 13",
    status: "Under review",
    type: "review",
  },
  {
    title: "Academic Interests Reflection",
    category: "Self-discovery",
    date: "Updated Nov 12",
    status: "Completed",
    type: "completed",
  },
  {
    title: "University Research",
    category: "Research",
    date: "Returned Nov 14",
    status: "Needs revision",
    type: "revision",
  },
];

const icons = {
  progress: Clock3,
  review: Clock3,
  completed: CheckCircle2,
  revision: RotateCcw,
};

export default function RecentAssignments() {
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <div>
          <h2>Recent assignments</h2>
          <p>Keep track of your latest tasks.</p>
        </div>

        <Link href="/student/assignments" className={styles.viewLink}>
          All assignments <ArrowRight size={15} />
        </Link>
      </div>

      <div className={styles.assignmentsList}>
        {assignments.map((item) => {
          const Icon = icons[item.type];

          return (
            <Link
              href="/student/assignments"
              className={styles.assignmentItem}
              key={item.title}
            >
              <div className={styles.assignmentIcon}>
                <FileText size={19} />
              </div>

              <div className={styles.assignmentContent}>
                <strong>{item.title}</strong>
                <span>
                  {item.category} · {item.date}
                </span>
              </div>

              <span
                className={`${styles.assignmentStatus} ${styles[item.type]}`}
              >
                <Icon size={13} />
                {item.status}
              </span>

              <ArrowRight size={16} className={styles.assignmentArrow} />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
