"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  UserRound,
  Target,
  ClipboardList,
  CalendarDays,
  FileText,
  BookOpen,
  History,
  MessageSquareWarning,
  Mail,
  MapPin,
  GraduationCap,
  Calendar,
  Pencil,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  AlertCircle,
  ChevronRight,
  Globe,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Profile.module.css";

const tabs = [
  { id: "overview", label: "Overview", icon: UserRound },
  { id: "goals", label: "Goals & Plan", icon: Target },
  { id: "assignments", label: "Assignments", icon: ClipboardList },
  { id: "deadlines", label: "Deadlines", icon: CalendarDays },
  { id: "resources", label: "Resources", icon: BookOpen },
  { id: "history", label: "Activity History", icon: History },
  { id: "feedback", label: "Issues & Feedback", icon: MessageSquareWarning },
];

const student = {
  name: "Alex Morgan",
  email: "alex.morgan@email.com",
  country: "Kyrgyzstan",
  admissionCountry: "United States",
  major: "Computer Science",
  grade: "Grade 11",
  graduationYear: "2027",
  admissionCycle: "Fall 2027",
  status: "Active student",
  startDate: "September 2026",
  initials: "AM",
};

const goals = [
  {
    title: "Define academic direction",
    description: "Choose intended major and academic interests",
    status: "Completed",
    progress: 100,
  },
  {
    title: "Build achievements profile",
    description: "Organize extracurricular activities and awards",
    status: "Completed",
    progress: 100,
  },
  {
    title: "Develop personal project",
    description: "Build and document a meaningful project",
    status: "In progress",
    progress: 65,
  },
  {
    title: "Reach target test scores",
    description: "Prepare for standardized tests",
    status: "In progress",
    progress: 40,
  },
  {
    title: "Prepare university applications",
    description: "Research and shortlist universities",
    status: "Not started",
    progress: 0,
  },
];

const activities = [
  {
    title: "Personal Statement submitted",
    description: "Your document was sent to your curator for review.",
    date: "November 14, 2026",
    type: "document",
  },
  {
    title: "Academic direction confirmed",
    description: "Your intended major was confirmed by your curator.",
    date: "November 10, 2026",
    type: "goal",
  },
  {
    title: "Profile created",
    description: "Your WISE student account was created.",
    date: "September 12, 2026",
    type: "account",
  },
];

function StatusBadge({ status }) {
  const className =
    status === "Completed" || status === "Approved"
      ? styles.statusSuccess
      : status === "In progress" || status === "In review"
        ? styles.statusProgress
        : status === "Not started" || status === "Not submitted"
          ? styles.statusMuted
          : styles.statusDefault;

  return <span className={`${styles.statusBadge} ${className}`}>{status}</span>;
}

function ProfileHero() {
  return (
    <section className={styles.profileHero}>
      <div className={styles.profileIdentity}>
        <div className={styles.profileAvatar}>{student.initials}</div>

        <div className={styles.profileMainInfo}>
          <div className={styles.nameLine}>
            <h1>{student.name}</h1>
            <span className={styles.verifiedBadge}>
              <ShieldCheck size={14} />
              WISE Student
            </span>
          </div>

          <p className={styles.profileEmail}>
            <Mail size={15} />
            {student.email}
          </p>

          <div className={styles.profileMeta}>
            <span>
              <MapPin size={14} /> {student.country}
            </span>
            <span>
              <GraduationCap size={14} /> {student.grade}
            </span>
            <span>
              <Calendar size={14} /> {student.admissionCycle}
            </span>
          </div>
        </div>
      </div>

      <div className={styles.profileHeroRight}>
        <StatusBadge status={student.status} />
        <button className={styles.editButton} type="button">
          <Pencil size={15} />
          Edit profile
        </button>
      </div>
    </section>
  );
}

function OverviewTab() {
  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Personal information</h2>
          <p>Your basic account and academic information</p>
        </div>
        <button className={styles.textButton} type="button">
          <Pencil size={14} />
          Edit
        </button>
      </div>

      <div className={styles.infoGrid}>
        <InfoItem label="Full name" value={student.name} />
        <InfoItem label="Email address" value={student.email} />
        <InfoItem label="Country of residence" value={student.country} />
        <InfoItem
          label="Target admission country"
          value={student.admissionCountry}
        />
        <InfoItem label="Current education" value={student.grade} />
        <InfoItem label="Graduation year" value={student.graduationYear} />
        <InfoItem label="Intended major" value={student.major} />
        <InfoItem label="Admission cycle" value={student.admissionCycle} />
        <InfoItem label="WISE start date" value={student.startDate} />
        <InfoItem label="Account status" value={student.status} />
      </div>

      <div className={styles.sectionDivider} />

      <div className={styles.sectionHeading}>
        <div>
          <h2>Academic profile</h2>
          <p>Your current academic and testing information</p>
        </div>
      </div>

      <div className={styles.academicGrid}>
        <div className={styles.academicCard}>
          <span className={styles.academicLabel}>Intended major</span>
          <div className={styles.academicValue}>
            <GraduationCap size={19} />
            <strong>{student.major}</strong>
          </div>
        </div>

        <div className={styles.academicCard}>
          <span className={styles.academicLabel}>Education level</span>
          <div className={styles.academicValue}>
            <BookOpen size={19} />
            <strong>{student.grade}</strong>
          </div>
        </div>

        <div className={styles.academicCard}>
          <span className={styles.academicLabel}>Admission destination</span>
          <div className={styles.academicValue}>
            <Globe size={19} />
            <strong>{student.admissionCountry}</strong>
          </div>
        </div>
      </div>

      <div className={styles.sectionDivider} />

      <div className={styles.sectionHeading}>
        <div>
          <h2>Test scores</h2>
          <p>Exam results added to your student profile</p>
        </div>
        <button className={styles.textButton} type="button">
          <Pencil size={14} />
          Update
        </button>
      </div>

      <div className={styles.testGrid}>
        <TestCard name="IELTS" score="—" detail="No score added" />
        <TestCard name="SAT" score="—" detail="No score added" />
        <TestCard name="TOEFL" score="—" detail="No score added" />
      </div>

      <div className={styles.sectionDivider} />
    </div>
  );
}

function InfoItem({ label, value }) {
  return (
    <div className={styles.infoItem}>
      <span>{label}</span>
      <strong>{value || "Not provided"}</strong>
    </div>
  );
}

function TestCard({ name, score, detail }) {
  return (
    <div className={styles.testCard}>
      <span className={styles.testName}>{name}</span>
      <strong className={styles.testScore}>{score}</strong>
      <span className={styles.testDetail}>{detail}</span>
    </div>
  );
}

function GoalsTab() {
  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Academic goals & admission plan</h2>
          <p>Your individual roadmap, managed together with your curator</p>
        </div>
      </div>

      <div className={styles.notice}>
        <Target size={19} />
        <p>
          Your admission plan is personalized. Your curator manages major
          milestones and deadlines based on your individual progress.
        </p>
      </div>

      <div className={styles.goalsList}>
        {goals.map((goal, index) => (
          <div className={styles.goalItem} key={goal.title}>
            <div className={styles.goalNumber}>
              {String(index + 1).padStart(2, "0")}
            </div>

            <div className={styles.goalBody}>
              <div className={styles.goalTop}>
                <div>
                  <h3>{goal.title}</h3>
                  <p>{goal.description}</p>
                </div>
                <StatusBadge status={goal.status} />
              </div>

              <div className={styles.goalProgressTrack}>
                <div
                  className={styles.goalProgressFill}
                  style={{ width: `${goal.progress}%` }}
                />
              </div>
              <span className={styles.goalProgressLabel}>
                {goal.progress}% complete
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className={styles.readOnlyNote}>
        <ShieldCheck size={17} />
        Major goals and their completion status are confirmed by your curator.
      </div>
    </div>
  );
}

function DocumentsList({ compact = false }) {
  return (
    <div className={styles.documentsList}>
      {documents.slice(0, compact ? 3 : documents.length).map((document) => (
        <div className={styles.documentRow} key={document.name}>
          <div className={styles.documentIcon}>
            <FileText size={18} />
          </div>
          <div className={styles.documentInfo}>
            <strong>{document.name}</strong>
            <span>{document.type}</span>
          </div>
          <StatusBadge status={document.status} />
          <button
            className={styles.rowAction}
            type="button"
            aria-label={`Open ${document.name}`}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      ))}
    </div>
  );
}

function DeadlinesTab() {
  const deadlines = [
    {
      date: "18 NOV",
      title: "Personal Statement Draft",
      category: "Essay writing",
      days: "2 days left",
      urgent: true,
    },
    {
      date: "24 NOV",
      title: "University Research",
      category: "Research",
      days: "8 days left",
    },
    {
      date: "28 NOV",
      title: "Activity List",
      category: "Documents",
      days: "12 days left",
    },
  ];

  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Upcoming deadlines</h2>
          <p>Important dates from your individual admission plan</p>
        </div>
      </div>

      <div className={styles.deadlineList}>
        {deadlines.map((item) => (
          <div className={styles.deadlineRow} key={item.title}>
            <div className={styles.deadlineDate}>{item.date}</div>
            <div className={styles.deadlineInfo}>
              <strong>{item.title}</strong>
              <span>{item.category}</span>
            </div>
            <span
              className={item.urgent ? styles.urgentText : styles.deadlineDays}
            >
              {item.urgent && <AlertCircle size={14} />}
              {item.days}
            </span>
          </div>
        ))}
      </div>

      <div className={styles.readOnlyNote}>
        <ShieldCheck size={17} />
        Deadlines are set by your curator. Contact them if you need a change.
      </div>
    </div>
  );
}

function AssignmentsTab() {
  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>My assignments</h2>
          <p>Tasks assigned to you by your curator</p>
        </div>
      </div>

      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>
          <ClipboardList size={25} />
        </div>
        <h3>No assignments to display</h3>
        <p>Your assigned tasks will appear here when your curator adds them.</p>
      </div>
    </div>
  );
}

function ResourcesTab() {
  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Learning resources</h2>
          <p>Materials shared with WISE students</p>
        </div>
      </div>

      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>
          <BookOpen size={25} />
        </div>
        <h3>No resources available yet</h3>
        <p>Guides, templates and learning materials will appear here.</p>
      </div>
    </div>
  );
}

function HistoryTab() {
  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Activity history</h2>
          <p>A record of important actions and updates in your account</p>
        </div>
      </div>

      <div className={styles.activityList}>
        {activities.map((activity) => (
          <div className={styles.activityRow} key={activity.title}>
            <div className={styles.activityIcon}>
              {activity.type === "document" ? (
                <FileText size={17} />
              ) : activity.type === "goal" ? (
                <Target size={17} />
              ) : (
                <UserRound size={17} />
              )}
            </div>
            <div className={styles.activityInfo}>
              <strong>{activity.title}</strong>
              <p>{activity.description}</p>
              <span>{activity.date}</span>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.readOnlyNote}>
        <ShieldCheck size={17} />
        Activity history is read-only and cannot be edited or deleted.
      </div>
    </div>
  );
}

function FeedbackTab() {
  return (
    <div className={styles.tabContent}>
      <div className={styles.sectionHeading}>
        <div>
          <h2>Issues & feedback</h2>
          <p>Questions or concerns related to your admission process</p>
        </div>
        <button className={styles.primaryButton} type="button">
          <MessageSquareWarning size={16} />
          New request
        </button>
      </div>

      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>
          <MessageSquareWarning size={25} />
        </div>
        <h3>No requests yet</h3>
        <p>Requests and curator responses will be available in this section.</p>
      </div>
    </div>
  );
}

function CuratorCard() {
  return (
    <aside className={styles.curatorCard}>
      <div className={styles.curatorHeading}>
        <div>
          <h3>Your curator</h3>
          <p>Your admissions guide</p>
        </div>
        <span className={styles.onlineIndicator} />
      </div>

      <div className={styles.curatorProfile}>
        <div className={styles.curatorAvatar}>JD</div>
        <div>
          <strong>Jordan Davis</strong>
          <span>Admissions Mentor</span>
        </div>
      </div>

      <div className={styles.curatorContact}>
        <Mail size={15} />
        <span>jordan@wise.example</span>
      </div>

      <button className={styles.curatorButton} type="button">
        Contact curator
        <ArrowUpRight size={15} />
      </button>
    </aside>
  );
}

export default function StudentProfilePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const syncTab = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      setActiveTab(tabs.some((item) => item.id === tab) ? tab : "overview");
    };

    syncTab();
    window.addEventListener("popstate", syncTab);

    return () => window.removeEventListener("popstate", syncTab);
  }, []);

  const changeTab = (tab) => {
    setActiveTab(tab);

    const url =
      tab === "overview" ? "/student/profile" : `/student/profile?tab=${tab}`;

    router.replace(url, { scroll: false });
  };

  const renderTab = () => {
    switch (activeTab) {
      case "goals":
        return <GoalsTab />;
      case "assignments":
        return <AssignmentsTab />;
      case "deadlines":
        return <DeadlinesTab />;
      case "documents":
        return (
          <div className={styles.tabContent}>
            <div className={styles.sectionHeading}>
              <div>
                <h2>Documents & essays</h2>
                <p>Track the documents required for your applications</p>
              </div>
            </div>
            <DocumentsList />
          </div>
        );
      case "resources":
        return <ResourcesTab />;
      case "history":
        return <HistoryTab />;
      case "feedback":
        return <FeedbackTab />;
      default:
        return <OverviewTab />;
    }
  };

  const activeLabel =
    tabs.find((tab) => tab.id === activeTab)?.label || "Overview";

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <main className={styles.profilePage}>
          <div className={styles.pageHeading}>
            <div>
              <span className={styles.eyebrow}>STUDENT WORKSPACE</span>
              <h1>My Profile</h1>
              <p>
                Manage your personal information and track your admission
                journey.
              </p>
            </div>
          </div>

          <ProfileHero />

          <div className={styles.profileLayout}>
            <div className={styles.profileMain}>
              <nav className={styles.tabs}>
                {tabs.map((tab) => {
                  const Icon = tab.icon;

                  return (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => changeTab(tab.id)}
                      className={`${styles.tabButton} ${
                        activeTab === tab.id ? styles.tabButtonActive : ""
                      }`}
                    >
                      <Icon size={16} />
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              <div className={styles.contentCard}>{renderTab()}</div>
            </div>

            <div className={styles.profileAside}>
              <CuratorCard />

              <div className={styles.helpCard}>
                <div className={styles.helpIcon}>
                  <AlertCircle size={18} />
                </div>
                <h3>Need help?</h3>
                <p>
                  Contact your curator if you have questions about your profile
                  or admission plan.
                </p>
                <button type="button" onClick={() => changeTab("feedback")}>
                  Get support <ArrowUpRight size={14} />
                </button>
              </div>
            </div>
          </div>

          <footer className={styles.pageFooter}>
            <span>© 2026 WISE. All rights reserved.</span>
            <span>{activeLabel}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
