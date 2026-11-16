"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  ClipboardList,
  Clock3,
  CheckCircle2,
  AlertCircle,
  FileText,
  ExternalLink,
  ArrowUpRight,
  CalendarDays,
  Filter,
  ChevronRight,
  Paperclip,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Assignments.module.css";

const assignments = [
  {
    id: 1,
    title: "Research universities in the USA",
    description:
      "Prepare a list of 10 universities that match your academic interests and goals.",
    category: "University Research",
    course: "College Applications",
    deadline: "2026-11-22",
    status: "In progress",
    priority: "High",
    mentor: "Sarah Johnson",
    type: "Research",
  },
  {
    id: 2,
    title: "Personal Statement — First Draft",
    description:
      "Write the first draft of your Common Application personal statement.",
    category: "Essay Writing",
    course: "Application Essays",
    deadline: "2026-11-25",
    status: "To do",
    priority: "High",
    mentor: "Sarah Johnson",
    type: "Document",
  },
  {
    id: 3,
    title: "Create your activities list",
    description:
      "Organize your extracurricular activities, achievements and leadership experience.",
    category: "Application Preparation",
    course: "College Applications",
    deadline: "2026-11-18",
    status: "Submitted",
    priority: "Medium",
    mentor: "Michael Brown",
    type: "Document",
  },
  {
    id: 4,
    title: "IELTS Study Plan",
    description:
      "Create a weekly IELTS preparation schedule with specific goals.",
    category: "Test Preparation",
    course: "IELTS",
    deadline: "2026-11-15",
    status: "Reviewed",
    priority: "Medium",
    mentor: "Sarah Johnson",
    type: "Document",
  },
  {
    id: 5,
    title: "University Requirements Analysis",
    description:
      "Compare admission requirements, deadlines and financial aid opportunities.",
    category: "University Research",
    course: "College Applications",
    deadline: "2026-11-12",
    status: "Overdue",
    priority: "High",
    mentor: "Michael Brown",
    type: "Research",
  },
];

const filters = [
  "All",
  "To do",
  "In progress",
  "Submitted",
  "Reviewed",
  "Overdue",
];

function StatusBadge({ status }) {
  const statusClass = {
    "To do": "todo",
    "In progress": "progress",
    Submitted: "submitted",
    Reviewed: "reviewed",
    Overdue: "overdue",
  }[status];

  return (
    <span className={`${styles.statusBadge} ${styles[statusClass]}`}>
      {status}
    </span>
  );
}

function formatDate(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function AssignmentsPage() {
  const [activeFilter, setActiveFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const filteredAssignments = useMemo(() => {
    return assignments.filter((assignment) => {
      const matchesFilter =
        activeFilter === "All" || assignment.status === activeFilter;

      const matchesSearch =
        assignment.title.toLowerCase().includes(search.toLowerCase()) ||
        assignment.category.toLowerCase().includes(search.toLowerCase());

      return matchesFilter && matchesSearch;
    });
  }, [activeFilter, search]);

  const counts = {
    all: assignments.length,
    active: assignments.filter(
      (item) => item.status === "To do" || item.status === "In progress",
    ).length,
    submitted: assignments.filter((item) => item.status === "Submitted").length,
    reviewed: assignments.filter((item) => item.status === "Reviewed").length,
    overdue: assignments.filter((item) => item.status === "Overdue").length,
  };

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.pageHeading}>
            <div>
              <div className={styles.breadcrumb}>
                <Link href="/student/dashboard">Dashboard</Link>
                <ChevronRight size={14} />
                <span>Assignments</span>
              </div>

              <h1>Assignments</h1>
              <p>Manage your tasks, track deadlines and submit your work.</p>
            </div>
          </div>

          <section className={styles.statsGrid}>
            <StatCard
              icon={<ClipboardList size={20} />}
              label="Total assignments"
              value={counts.all}
              color="blue"
            />
            <StatCard
              icon={<Clock3 size={20} />}
              label="In progress"
              value={counts.active}
              color="orange"
            />
            <StatCard
              icon={<CheckCircle2 size={20} />}
              label="Reviewed"
              value={counts.reviewed}
              color="green"
            />
            <StatCard
              icon={<AlertCircle size={20} />}
              label="Overdue"
              value={counts.overdue}
              color="red"
            />
          </section>

          <section className={styles.contentCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>Your assignments</h2>
                <p>All tasks assigned by your admissions mentor</p>
              </div>
              <span className={styles.totalCount}>
                {filteredAssignments.length} assignments
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.filters}>
                {filters.map((filter) => (
                  <button
                    key={filter}
                    className={`${styles.filterButton} ${
                      activeFilter === filter ? styles.filterActive : ""
                    }`}
                    onClick={() => setActiveFilter(filter)}
                  >
                    {filter}
                    {filter === "All" && <span>{counts.all}</span>}
                  </button>
                ))}
              </div>

              <div className={styles.searchBox}>
                <Search size={17} />
                <input
                  type="text"
                  placeholder="Search assignments..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className={styles.assignmentList}>
              {filteredAssignments.length > 0 ? (
                filteredAssignments.map((assignment) => (
                  <AssignmentCard key={assignment.id} assignment={assignment} />
                ))
              ) : (
                <div className={styles.emptyState}>
                  <ClipboardList size={32} />
                  <h3>No assignments found</h3>
                  <p>Try changing your search or selected filter.</p>
                  <button
                    onClick={() => {
                      setSearch("");
                      setActiveFilter("All");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </section>

          <div className={styles.bottomNote}>
            <div className={styles.noteIcon}>
              <AlertCircle size={19} />
            </div>
            <div>
              <strong>Need help with an assignment?</strong>
              <p>
                Contact your assigned mentor if you have questions about
                instructions, deadlines or submissions.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function StatCard({ icon, label, value, color }) {
  return (
    <div className={styles.statCard}>
      <div className={`${styles.statIcon} ${styles[color]}`}>{icon}</div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function AssignmentCard({ assignment }) {
  return (
    <div className={styles.assignmentCard}>
      <div className={styles.assignmentIcon}>
        <FileText size={21} />
      </div>

      <div className={styles.assignmentInfo}>
        <div className={styles.assignmentTitleRow}>
          <h3>{assignment.title}</h3>
          <StatusBadge status={assignment.status} />
        </div>

        <p className={styles.description}>{assignment.description}</p>

        <div className={styles.assignmentMeta}>
          <span>{assignment.category}</span>
          <span className={styles.metaDot}>•</span>
          <span>{assignment.course}</span>
          <span className={styles.metaDot}>•</span>
          <span>Mentor: {assignment.mentor}</span>
        </div>
      </div>

      <div className={styles.assignmentRight}>
        <div className={styles.deadline}>
          <CalendarDays size={15} />
          <span>{formatDate(assignment.deadline)}</span>
        </div>
      </div>
    </div>
  );
}
