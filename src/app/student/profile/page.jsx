"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
  AlertCircle,
  Globe,
  ExternalLink,
  ShieldCheck,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Profile.module.css";
import { useAdmin } from "../../admin/context/AdminContext";

const tabs = [
  { id: "overview", label: "Overview", icon: UserRound },
  { id: "goals", label: "Goals & Plan", icon: Target },
  { id: "assignments", label: "Assignments", icon: ClipboardList },
  { id: "deadlines", label: "Deadlines", icon: CalendarDays },
  { id: "resources", label: "Resources", icon: BookOpen },
  { id: "history", label: "Activity History", icon: History },
  { id: "feedback", label: "Issues & Feedback", icon: MessageSquareWarning },
];

function StatusBadge({ status }) {
  const className =
    status === "Completed" || status === "Approved" || status === "Verified"
      ? styles.statusSuccess
      : status === "In progress" ||
          status === "In Progress" ||
          status === "In review" ||
          status === "Under Review" ||
          status === "Ready for Review" ||
          status === "Submitted"
        ? styles.statusProgress
        : status === "Not started" ||
            status === "Not Started" ||
            status === "Not submitted"
          ? styles.statusMuted
          : styles.statusDefault;

  return <span className={`${styles.statusBadge} ${className}`}>{status}</span>;
}

export default function StudentProfilePage() {
  const router = useRouter();
  const {
    students,
    curators,
    goals,
    assignments,
    deadlines,
    resources,
    activities,
    requestGoalReview,
  } = useAdmin();

  const student = students.find((s) => s.id === "stu-1") || students[0];
  const curator = curators.find((c) => c.id === student?.curatorId);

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

  const studentGoals = useMemo(
    () => goals.filter((g) => g.studentId === student?.id),
    [goals, student],
  );

  const studentAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.studentId === student?.id ||
            a.assignedStudentIds?.includes(student?.id)),
      ),
    [assignments, student],
  );

  const studentDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => d.studentId === student?.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [deadlines, student],
  );

  const studentResources = useMemo(() => {
    if (!student) return [];
    return resources.filter(
      (r) =>
        !r.archived &&
        r.visibility === "Published" &&
        (r.audienceType === "All Students" ||
          (r.audienceType === "Group" && r.audienceTarget === student.group) ||
          (r.audienceType === "Individual Student" &&
            r.audienceTarget === student.name)),
    );
  }, [resources, student]);

  const studentActivities = useMemo(
    () =>
      activities.filter(
        (act) =>
          act.studentId === student?.id ||
          (student && act.actor === student.name),
      ),
    [activities, student],
  );

  if (!student) return null;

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
                Track your admission roadmap, deadlines, assignments, and
                resources.
              </p>
            </div>
          </div>

          <section className={styles.profileHero}>
            <div className={styles.profileIdentity}>
              <div className={styles.profileAvatar}>{student.initials}</div>

              <div className={styles.profileMainInfo}>
                <div className={styles.nameLine}>
                  <h1>{student.name}</h1>
                  <span className={styles.verifiedBadge}>
                    <ShieldCheck size={14} />
                    WISE Student · {student.progress}% Progress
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
                    <Calendar size={14} /> {student.cycle}
                  </span>
                </div>
              </div>
            </div>

            <div className={styles.profileHeroRight}>
              <StatusBadge status={student.status} />
              <Link
                href="/student"
                className={styles.editButton}
                style={{ textDecoration: "none" }}
              >
                <Pencil size={15} />
                Full My Profile
              </Link>
            </div>
          </section>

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

              <div className={styles.contentCard}>
                {activeTab === "overview" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Personal information</h2>
                        <p>Your basic account and academic information</p>
                      </div>
                      <Link
                        href="/student"
                        className={styles.textButton}
                        style={{ textDecoration: "none" }}
                      >
                        <Pencil size={14} />
                        Edit in My Profile
                      </Link>
                    </div>

                    <div className={styles.infoGrid}>
                      <InfoItem label="Full name" value={student.name} />
                      <InfoItem label="Email address" value={student.email} />
                      <InfoItem
                        label="Country of residence"
                        value={student.country}
                      />
                      <InfoItem
                        label="Target admission country"
                        value={student.targetCountry}
                      />
                      <InfoItem label="Current education" value={student.grade} />
                      <InfoItem
                        label="Graduation year"
                        value={student.graduationYear || "2027"}
                      />
                      <InfoItem label="Intended major" value={student.major} />
                      <InfoItem label="Admission cycle" value={student.cycle} />
                      <InfoItem
                        label="WISE start date"
                        value={student.programStartDate || student.joinedDate}
                      />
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
                        <span className={styles.academicLabel}>
                          Intended major
                        </span>
                        <div className={styles.academicValue}>
                          <GraduationCap size={19} />
                          <strong>{student.major}</strong>
                        </div>
                      </div>

                      <div className={styles.academicCard}>
                        <span className={styles.academicLabel}>GPA</span>
                        <div className={styles.academicValue}>
                          <BookOpen size={19} />
                          <strong>{student.gpa || "—"}</strong>
                        </div>
                      </div>

                      <div className={styles.academicCard}>
                        <span className={styles.academicLabel}>
                          Admission destination
                        </span>
                        <div className={styles.academicValue}>
                          <Globe size={19} />
                          <strong>{student.targetCountry}</strong>
                        </div>
                      </div>
                    </div>

                    <div className={styles.sectionDivider} />

                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Test scores</h2>
                        <p>Exam results added to your student profile</p>
                      </div>
                      <Link
                        href="/student"
                        className={styles.textButton}
                        style={{ textDecoration: "none" }}
                      >
                        <Pencil size={14} />
                        Update
                      </Link>
                    </div>

                    <div className={styles.testGrid}>
                      <TestCard
                        name="IELTS"
                        score={student.ieltsScore || "—"}
                        detail="Academic English"
                      />
                      <TestCard
                        name="SAT"
                        score={student.satScore || "—"}
                        detail="Scholastic Assessment"
                      />
                      <TestCard
                        name="TOEFL"
                        score={student.toeflScore || "—"}
                        detail="iBT Score"
                      />
                    </div>
                  </div>
                )}

                {activeTab === "goals" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Academic goals &amp; admission plan</h2>
                        <p>
                          Overall progress ({student.progress}%) is weighted by
                          curator-confirmed goals
                        </p>
                      </div>
                    </div>

                    <div className={styles.notice}>
                      <Target size={19} />
                      <p>
                        You cannot self-confirm completion of major goals. Once
                        milestones are ready, request review from your curator.
                      </p>
                    </div>

                    <div className={styles.goalsList}>
                      {studentGoals.map((goal, index) => (
                        <div className={styles.goalItem} key={goal.id}>
                          <div className={styles.goalNumber}>
                            {String(index + 1).padStart(2, "0")}
                          </div>

                          <div className={styles.goalBody}>
                            <div className={styles.goalTop}>
                              <div>
                                <h3>
                                  {goal.title}{" "}
                                  <small style={{ color: "#1769ea", fontWeight: 700 }}>
                                    ({goal.weight ?? 20}% weight)
                                  </small>
                                </h3>
                                <p>{goal.description || goal.notes}</p>
                                {goal.completionCriteria && (
                                  <p style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                                    Criteria: {goal.completionCriteria}
                                  </p>
                                )}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <StatusBadge status={goal.status} />
                                {goal.status === "In Progress" && (
                                  <button
                                    type="button"
                                    className={styles.textButton}
                                    onClick={() =>
                                      requestGoalReview(goal.id, student.name)
                                    }
                                  >
                                    Request Review
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className={styles.goalProgressTrack}>
                              <div
                                className={styles.goalProgressFill}
                                style={{ width: `${goal.progress}%` }}
                              />
                            </div>
                            <span className={styles.goalProgressLabel}>
                              {goal.progress}% · Target: {goal.targetDate}
                              {goal.confirmedBy
                                ? ` · Confirmed by ${goal.confirmedBy}`
                                : ""}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className={styles.readOnlyNote}>
                      <ShieldCheck size={17} />
                      Major goals and their completion status are confirmed by
                      your curator or administrator.
                    </div>
                  </div>
                )}

                {activeTab === "assignments" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>My assignments</h2>
                        <p>Tasks assigned to you by your curator</p>
                      </div>
                      <Link
                        href="/student/assignments"
                        className={styles.primaryButton}
                        style={{ textDecoration: "none" }}
                      >
                        Open Assignments Workspace
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>

                    <div className={styles.documentsList}>
                      {studentAssignments.map((asg) => (
                        <div className={styles.documentRow} key={asg.id}>
                          <div className={styles.documentIcon}>
                            <ClipboardList size={18} />
                          </div>
                          <div className={styles.documentInfo}>
                            <strong>{asg.title}</strong>
                            <span>
                              {asg.category} · Due {asg.deadline} ·{" "}
                              {(asg.submissions || []).length} attempts
                            </span>
                          </div>
                          <StatusBadge status={asg.status} />
                          <Link
                            href="/student/assignments"
                            className={styles.textButton}
                            style={{ textDecoration: "none" }}
                          >
                            Open
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "deadlines" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Upcoming &amp; past deadlines</h2>
                        <p>Important dates from your individual admission plan</p>
                      </div>
                    </div>

                    <div className={styles.deadlineList}>
                      {studentDeadlines.map((item) => {
                        const d = new Date(`${item.date}T12:00:00`);
                        const label = `${String(d.getDate()).padStart(2, "0")} ${d
                          .toLocaleDateString("en-US", { month: "short" })
                          .toUpperCase()}`;
                        return (
                          <div className={styles.deadlineRow} key={item.id}>
                            <div className={styles.deadlineDate}>{label}</div>
                            <div className={styles.deadlineInfo}>
                              <strong>{item.title}</strong>
                              <span>
                                {item.category}
                                {item.initialDate && item.initialDate !== item.date
                                  ? ` · Initial: ${item.initialDate}`
                                  : ""}
                              </span>
                            </div>
                            <StatusBadge
                              status={
                                item.completed
                                  ? "Completed"
                                  : item.urgent
                                    ? "In review"
                                    : "In progress"
                              }
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className={styles.readOnlyNote}>
                      <ShieldCheck size={17} />
                      Deadlines are set by your curator. Contact them if you
                      need a change.
                    </div>
                  </div>
                )}

                {activeTab === "resources" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Learning resources</h2>
                        <p>Materials shared with your cohort and profile</p>
                      </div>
                      <Link
                        href="/student/resources"
                        className={styles.textButton}
                        style={{ textDecoration: "none" }}
                      >
                        Browse All Resources
                        <ArrowUpRight size={14} />
                      </Link>
                    </div>

                    <div className={styles.documentsList}>
                      {studentResources.map((res) => (
                        <div className={styles.documentRow} key={res.id}>
                          <div className={styles.documentIcon}>
                            <BookOpen size={18} />
                          </div>
                          <div className={styles.documentInfo}>
                            <strong>{res.title}</strong>
                            <span>
                              {res.type} · {res.category}
                            </span>
                          </div>
                          <a
                            href={res.url}
                            target="_blank"
                            rel="noreferrer"
                            className={styles.textButton}
                            style={{ textDecoration: "none" }}
                          >
                            Open
                            <ExternalLink size={13} />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === "history" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Activity history</h2>
                        <p>
                          A record of important actions and updates in your
                          account
                        </p>
                      </div>
                    </div>

                    <div className={styles.activityList}>
                      {studentActivities.map((activity) => (
                        <div className={styles.activityRow} key={activity.id}>
                          <div className={styles.activityIcon}>
                            {activity.type === "goal" ? (
                              <Target size={17} />
                            ) : activity.type === "assignment" ? (
                              <FileText size={17} />
                            ) : (
                              <UserRound size={17} />
                            )}
                          </div>
                          <div className={styles.activityInfo}>
                            <strong>
                              {activity.actor} {activity.action}
                            </strong>
                            <span>{activity.time}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className={styles.readOnlyNote}>
                      <ShieldCheck size={17} />
                      Activity history is read-only and cannot be edited or
                      deleted.
                    </div>
                  </div>
                )}

                {activeTab === "feedback" && (
                  <div className={styles.tabContent}>
                    <div className={styles.sectionHeading}>
                      <div>
                        <h2>Feedback &amp; updates</h2>
                        <p>Recent curator review notes and revision feedback</p>
                      </div>
                      <Link
                        href="/student/messages"
                        className={styles.primaryButton}
                        style={{ textDecoration: "none" }}
                      >
                        Open Notifications
                        <ArrowUpRight size={15} />
                      </Link>
                    </div>

                    <div className={styles.documentsList}>
                      {studentAssignments
                        .filter((a) => a.feedback)
                        .map((a) => (
                          <div className={styles.documentRow} key={a.id}>
                            <div className={styles.documentIcon}>
                              <MessageSquareWarning size={18} />
                            </div>
                            <div className={styles.documentInfo}>
                              <strong>{a.title}</strong>
                              <span>{a.feedback}</span>
                            </div>
                            <StatusBadge status={a.status} />
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={styles.profileAside}>
              <aside className={styles.curatorCard}>
                <div className={styles.curatorHeading}>
                  <div>
                    <h3>Your curator</h3>
                    <p>Your admissions guide</p>
                  </div>
                  <span className={styles.onlineIndicator} />
                </div>

                <div className={styles.curatorProfile}>
                  <div className={styles.curatorAvatar}>
                    {curator?.initials || "SJ"}
                  </div>
                  <div>
                    <strong>{curator?.name || "Sarah Johnson"}</strong>
                    <span>{curator?.specialization || "Admissions Mentor"}</span>
                  </div>
                </div>

                <div className={styles.curatorContact}>
                  <Mail size={15} />
                  <span>{curator?.email || "sarah.johnson@wise.edu"}</span>
                </div>

                <Link
                  href="/student/messages"
                  className={styles.curatorButton}
                  style={{ textDecoration: "none", justifyContent: "center" }}
                >
                  View Notifications
                  <ArrowUpRight size={15} />
                </Link>
              </aside>

              <div className={styles.helpCard}>
                <div className={styles.helpIcon}>
                  <AlertCircle size={18} />
                </div>
                <h3>Personal Details</h3>
                <p>
                  Manage your schools, test scores, activities, and university
                  shortlist on your full profile page.
                </p>
                <Link
                  href="/student"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    color: "#1769ea",
                    fontSize: 13,
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Open My Profile <ArrowUpRight size={14} />
                </Link>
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
