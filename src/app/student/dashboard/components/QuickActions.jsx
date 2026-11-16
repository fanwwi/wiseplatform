import Link from "next/link";
import {
  UploadCloud,
  FileText,
  GraduationCap,
  MessageCircle,
} from "lucide-react";
import styles from "../Dashboard.module.css";

const actions = [
  {
    title: "My assignments",
    description: "View and submit your work",
    href: "/student/assignments",
    icon: UploadCloud,
  },
  {
    title: "My documents",
    description: "Manage files and essays",
    href: "/student/profile?tab=documents",
    icon: FileText,
  },
  {
    title: "Universities",
    description: "Explore your university list",
    href: "/student/universities",
    icon: GraduationCap,
  },
  {
    title: "Contact curator",
    description: "Get help with your journey",
    href: "/student/messages",
    icon: MessageCircle,
  },
];

export default function QuickActions() {
  return (
    <section className={styles.quickActions}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Quick actions</h2>
          <p>Everything you need, just one click away.</p>
        </div>
      </div>

      <div className={styles.actionsGrid}>
        {actions.map((action) => {
          const Icon = action.icon;

          return (
            <Link
              href={action.href}
              key={action.title}
              className={styles.actionCard}
            >
              <div className={styles.actionIcon}>
                <Icon size={21} />
              </div>

              <div className={styles.actionText}>
                <strong>{action.title}</strong>
                <span>{action.description}</span>
              </div>

              <span className={styles.actionArrow}>↗</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
