"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  AlertCircle,
  RefreshCw,
  Target,
  FileText,
  GraduationCap,
  MessageCircle,
  UploadCloud,
  ChevronRight,
} from "lucide-react";

import Sidebar from "./components/Sidebar";
import styles from "./Dashboard.module.css";
import Header from "./components/Header";

const stats = [
  { label: "Completed tasks", value: 18, icon: CheckCircle2, type: "success" },
  { label: "Pending review", value: 4, icon: Clock3, type: "primary" },
  { label: "Needs revision", value: 2, icon: RefreshCw, type: "warning" },
  { label: "Overdue tasks", value: 3, icon: AlertCircle, type: "danger" },
];

const goals = [
  { title: "Define academic direction", status: "Completed", progress: 100 },
  { title: "Build achievements profile", status: "Completed", progress: 100 },
  { title: "Develop personal project", status: "In progress", progress: 65 },
  { title: "Reach target test scores", status: "In progress", progress: 40 },
  {
    title: "Prepare university applications",
    status: "Not started",
    progress: 0,
  },
];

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
  },
  {
    day: "28",
    month: "NOV",
    title: "Activity List",
    category: "Documents",
    remaining: "12 days left",
  },
];

const actions = [
  {
    title: "Universities",
    description: "Explore your shortlist",
    icon: GraduationCap,
    href: "/student/universities",
  },
  {
    title: "Contact curator",
    description: "Get help with your plan",
    icon: MessageCircle,
    href: "/student/messages",
  },
];

export default function StudentDashboard() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.dashboardMain}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.dashboardContent}>
          {/* Welcome */}
          <section className={styles.welcomeSection}>
            <div>
              <div className={styles.welcomeEyebrow}>
                <span className={styles.welcomeDot} />
                STUDENT WORKSPACE
              </div>

              <h1>Good afternoon, Student!</h1>
              <p>
                Keep moving forward. Here&apos;s what&apos;s happening with your
                university applications.
              </p>
            </div>

            <div className={styles.welcomeMeta}>
              <span className={styles.statusBadge}>Active student</span>
              <span className={styles.cycleLabel}>
                <GraduationCap size={16} />
                Fall 2027 admissions
              </span>
            </div>
          </section>

          {/* Main progress */}
          <section className={styles.progressCard}>
            <div className={styles.progressCardTop}>
              <div>
                <span className={styles.progressEyebrow}>
                  YOUR ADMISSIONS JOURNEY
                </span>
                <h2>Overall progress</h2>
                <p>Your progress is based on curator-approved goals.</p>
              </div>

              <div className={styles.progressPercentage}>62%</div>
            </div>

            <div className={styles.progressTrack}>
              <div className={styles.progressFill} style={{ width: "62%" }} />
            </div>

            <div className={styles.progressCardBottom}>
              <span>
                <CheckCircle2 size={16} />3 of 5 major goals completed
              </span>
              <Link href="/student/profile?tab=goals">
                View your plan <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>

          {/* Statistics */}
          <section className={styles.statsGrid}>
            {stats.map((item) => {
              const Icon = item.icon;

              return (
                <div className={styles.statCard} key={item.label}>
                  <div className={`${styles.statIcon} ${styles[item.type]}`}>
                    <Icon size={20} />
                  </div>

                  <div className={styles.statInfo}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>

                  <ArrowUpRight size={17} className={styles.statArrow} />
                </div>
              );
            })}
          </section>

          {/* Main content grid */}
          <div className={styles.dashboardGrid}>
            <div className={styles.dashboardColumn}>
              {/* Goals */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>Goals & Plan</h2>
                    <p>Your major admissions milestones</p>
                  </div>

                  <Link
                    href="/student/profile?tab=goals"
                    className={styles.viewAll}
                  >
                    View all <ChevronRight size={16} />
                  </Link>
                </div>

                <div className={styles.goalsList}>
                  {goals.map((goal, index) => (
                    <div className={styles.goalItem} key={goal.title}>
                      <div className={styles.goalNumber}>
                        {goal.progress === 100 ? (
                          <CheckCircle2 size={19} />
                        ) : (
                          String(index + 1).padStart(2, "0")
                        )}
                      </div>

                      <div className={styles.goalContent}>
                        <div className={styles.goalTop}>
                          <strong>{goal.title}</strong>
                          <span
                            className={`${styles.goalStatus} ${
                              goal.progress === 100
                                ? styles.goalCompleted
                                : goal.progress > 0
                                  ? styles.goalInProgress
                                  : styles.goalNotStarted
                            }`}
                          >
                            {goal.status}
                          </span>
                        </div>

                        <div className={styles.goalTrack}>
                          <div
                            className={styles.goalFill}
                            style={{ width: `${goal.progress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Assignments */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>Recent assignments</h2>
                    <p>Keep track of your latest tasks</p>
                  </div>

                  <Link href="/student/assignments" className={styles.viewAll}>
                    View all <ChevronRight size={16} />
                  </Link>
                </div>

                <div className={styles.assignmentEmpty}>
                  <div className={styles.assignmentEmptyIcon}>
                    <Target size={23} />
                  </div>
                  <strong>Your assignment workspace</strong>
                  <p>Your latest assigned tasks will appear here.</p>
                  <Link href="/student/assignments">
                    Open assignments <ArrowUpRight size={15} />
                  </Link>
                </div>
              </section>
            </div>

            <div className={styles.dashboardColumn}>
              {/* Deadlines */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>Upcoming deadlines</h2>
                    <p>What needs your attention</p>
                  </div>

                  <Link
                    href="/student/profile?tab=deadlines"
                    className={styles.viewAll}
                  >
                    View all <ChevronRight size={16} />
                  </Link>
                </div>

                <div className={styles.deadlineList}>
                  {deadlines.map((deadline) => (
                    <div className={styles.deadlineItem} key={deadline.title}>
                      <div className={styles.deadlineDate}>
                        <strong>{deadline.day}</strong>
                        <span>{deadline.month}</span>
                      </div>

                      <div className={styles.deadlineInfo}>
                        <strong>{deadline.title}</strong>
                        <span>{deadline.category}</span>
                        <small
                          className={deadline.urgent ? styles.urgentText : ""}
                        >
                          {deadline.remaining}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Quick actions */}
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div>
                    <h2>Quick actions</h2>
                    <p>Jump straight into your workspace</p>
                  </div>
                </div>

                <div className={styles.quickActionsGrid}>
                  {actions.map((action) => {
                    const Icon = action.icon;

                    return (
                      <Link
                        href={action.href}
                        className={styles.quickAction}
                        key={action.title}
                      >
                        <div className={styles.quickActionIcon}>
                          <Icon size={20} />
                        </div>

                        <div>
                          <strong>{action.title}</strong>
                          <span>{action.description}</span>
                        </div>

                        <ArrowUpRight size={16} className={styles.quickArrow} />
                      </Link>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          <footer className={styles.dashboardFooter}>
            <span>© 2026 WISE. All rights reserved.</span>
            <span>Your journey. Your future.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
