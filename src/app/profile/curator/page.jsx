"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  UserRound,
  Users,
  CheckCircle2,
  Clock3,
  AlertCircle,
  TrendingUp,
  Search,
  Mail,
  Phone,
  Calendar,
  Briefcase,
  Pencil,
  History,
  Settings,
  Bell,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Camera,
  CheckCheck,
  Check,
  ArrowUpRight,
  Languages,
} from "lucide-react";

import styles from "./CuratorProfile.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";

const curatorTabs = [
  { id: "overview", label: "Personal & Overview", icon: UserRound },
  { id: "students", label: "My Students", icon: Users },
  { id: "reviews", label: "Submissions & Reviews", icon: ClipboardCheck },
  { id: "activity", label: "My Activity", icon: History },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
];

const activityFilters = [
  { id: "all", label: "All Activity" },
  { id: "review", label: "Recently Reviewed" },
  { id: "assignment", label: "Recently Assigned" },
  { id: "goal", label: "Modified Goals" },
  { id: "deadline", label: "Rescheduled Deadlines" },
  { id: "feedback", label: "Latest Feedback" },
];

export default function CuratorProfilePage() {
  const {
    currentCurator,
    students,
    assignments,
    activities,
    notifications,
    updateCurator,
    reviewAssignment,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAdmin();

  const [activeTab, setActiveTab] = useState("overview");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentStatusFilter, setStudentStatusFilter] = useState("All");
  const [studentCycleFilter, setStudentCycleFilter] = useState("All");
  const [studentIssueFilter, setStudentIssueFilter] = useState("All");
  const [activityFilter, setActivityFilter] = useState("all");
  const [notifFilter, setNotifFilter] = useState("All");

  const [showEditModal, setShowEditModal] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewFeedback, setReviewFeedback] = useState("");

  const [profileForm, setProfileForm] = useState({
    name: "",
    phone: "",
    specialization: "",
    region: "",
    bio: "",
  });

  function openEditProfile() {
    if (!currentCurator) return;
    setProfileForm({
      name: currentCurator.name,
      phone: currentCurator.phone || "",
      specialization: currentCurator.specialization || "",
      region: currentCurator.region || "",
      bio: currentCurator.bio || "",
    });
    setShowEditModal(true);
  }

  function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !currentCurator) return;
    const url = URL.createObjectURL(file);
    updateCurator(currentCurator.id, { photoUrl: url });
  }

  const assignedStudents = useMemo(
    () => students.filter((s) => s.curatorId === currentCurator?.id),
    [students, currentCurator],
  );

  const activeStudents = useMemo(
    () => assignedStudents.filter((s) => s.status === "Active"),
    [assignedStudents],
  );

  const completedStudents = useMemo(
    () =>
      assignedStudents.filter(
        (s) => s.status === "Archived" || s.progress === 100,
      ),
    [assignedStudents],
  );

  const myStudentIds = useMemo(
    () => new Set(assignedStudents.map((s) => s.id)),
    [assignedStudents],
  );

  const curatorAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !a.archived &&
          (a.curatorId === currentCurator?.id || myStudentIds.has(a.studentId)),
      ),
    [assignments, currentCurator, myStudentIds],
  );

  const pendingReviewsList = useMemo(
    () =>
      curatorAssignments.filter((a) =>
        ["Submitted", "Under Review", "Revision Required"].includes(a.status),
      ),
    [curatorAssignments],
  );

  const overdueAssignmentsList = useMemo(
    () => curatorAssignments.filter((a) => a.status === "Overdue"),
    [curatorAssignments],
  );

  const avgStudentProgress = useMemo(() => {
    if (activeStudents.length === 0) return 0;
    return Math.round(
      activeStudents.reduce((sum, s) => sum + s.progress, 0) /
        activeStudents.length,
    );
  }, [activeStudents]);

  const studentStatsMap = useMemo(() => {
    const map = {};
    assignedStudents.forEach((stu) => {
      const stuAsgs = curatorAssignments.filter(
        (a) => a.studentId === stu.id || a.assignedStudentIds?.includes(stu.id),
      );
      map[stu.id] = {
        overdueCount: stuAsgs.filter((a) => a.status === "Overdue").length,
        pendingReviewCount: stuAsgs.filter((a) =>
          ["Submitted", "Under Review", "Revision Required"].includes(a.status),
        ).length,
      };
    });
    return map;
  }, [assignedStudents, curatorAssignments]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return assignedStudents.filter((stu) => {
      const st = studentStatsMap[stu.id] || {
        overdueCount: 0,
        pendingReviewCount: 0,
      };
      const matchesStatus =
        studentStatusFilter === "All" || stu.status === studentStatusFilter;
      const matchesCycle =
        studentCycleFilter === "All" || stu.cycle === studentCycleFilter;
      const matchesIssue =
        studentIssueFilter === "All"
          ? true
          : studentIssueFilter === "Overdue"
            ? st.overdueCount > 0
            : st.pendingReviewCount > 0;
      const matchesQuery =
        !q ||
        stu.name.toLowerCase().includes(q) ||
        stu.country.toLowerCase().includes(q) ||
        stu.major.toLowerCase().includes(q);
      return matchesStatus && matchesCycle && matchesIssue && matchesQuery;
    });
  }, [
    assignedStudents,
    studentStatsMap,
    studentSearch,
    studentStatusFilter,
    studentCycleFilter,
    studentIssueFilter,
  ]);

  const curatorActivities = useMemo(() => {
    return activities.filter((act) => {
      const belongs =
        act.curatorId === currentCurator?.id ||
        act.actor === currentCurator?.name ||
        (act.studentId && myStudentIds.has(act.studentId));
      if (!belongs) return false;
      if (activityFilter === "all") return true;
      return (act.category || act.type) === activityFilter;
    });
  }, [activities, currentCurator, myStudentIds, activityFilter]);

  const curatorNotifications = useMemo(() => {
    return notifications.filter((n) => {
      const relevant =
        n.targetRole === "Curator" ||
        n.curatorId === currentCurator?.id ||
        (n.studentId && myStudentIds.has(n.studentId));
      if (!relevant) return false;
      if (notifFilter === "All") return true;
      if (notifFilter === "Unread") return !n.read;
      return n.type === notifFilter;
    });
  }, [notifications, currentCurator, myStudentIds, notifFilter]);

  const unreadCuratorCount = useMemo(
    () => curatorNotifications.filter((n) => !n.read).length,
    [curatorNotifications],
  );

  const uniqueCycles = useMemo(
    () => Array.from(new Set(assignedStudents.map((s) => s.cycle))),
    [assignedStudents],
  );

  if (!currentCurator) return null;

  const langPrefs = currentCurator.notificationPrefs || {
    newSubmissions: true,
    overdueAlerts: true,
    deadlineReminders: true,
    goalReviewRequests: true,
    digestFrequency: "Daily",
  };

  function togglePref(key) {
    updateCurator(currentCurator.id, {
      notificationPrefs: { ...langPrefs, [key]: !langPrefs[key] },
    });
  }

  return (
    <div>
      {/* Hero Card */}
      <section className={styles.heroCard}>
        <div className={styles.heroIdentity}>
          <label
            className={styles.avatarWrap}
            title="Upload profile photo"
            style={{ cursor: "pointer" }}
          >
            {currentCurator.photoUrl ? (
              <img
                src={currentCurator.photoUrl}
                alt={currentCurator.name}
                className={styles.avatarImg}
              />
            ) : (
              currentCurator.initials
            )}
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              style={{ display: "none" }}
            />
          </label>

          <div className={styles.heroInfo}>
            <div className={styles.heroNameRow}>
              <h1>{currentCurator.name}</h1>
              <StatusBadge value={currentCurator.status} />
              <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                {currentCurator.language || "English"}
              </span>
            </div>

            <p className={styles.heroSpecialty}>
              {currentCurator.specialization} · {currentCurator.region}
            </p>

            <div className={styles.heroMeta}>
              <span>
                <Mail size={14} /> {currentCurator.email}
              </span>
              <span>
                <Phone size={14} /> {currentCurator.phone}
              </span>
              <span>
                <Calendar size={14} /> Joined {currentCurator.joined}
              </span>
            </div>
          </div>
        </div>

        <div className={styles.heroActions}>
          <button
            type="button"
            className={adminStyles.secondaryButton}
            onClick={() => setActiveTab("reviews")}
          >
            <ClipboardCheck size={15} />
            Review Queue ({pendingReviewsList.length})
          </button>
          <button
            type="button"
            className={adminStyles.primaryButton}
            onClick={openEditProfile}
          >
            <Pencil size={15} />
            Edit My Profile
          </button>
        </div>
      </section>

      {/* Work Overview KPIs */}
      <section className={styles.overviewGrid} aria-label="Work overview">
        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>Assigned Students</span>
            <div className={`${styles.overviewIcon} ${styles.iconBlue}`}>
              <Users size={16} />
            </div>
          </div>
          <strong>{assignedStudents.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>Active Students</span>
            <div className={`${styles.overviewIcon} ${styles.iconGreen}`}>
              <CheckCircle2 size={16} />
            </div>
          </div>
          <strong>{activeStudents.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>Completed Students</span>
            <div className={`${styles.overviewIcon} ${styles.iconPurple}`}>
              <Briefcase size={16} />
            </div>
          </div>
          <strong>{completedStudents.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>Pending Reviews</span>
            <div className={`${styles.overviewIcon} ${styles.iconOrange}`}>
              <Clock3 size={16} />
            </div>
          </div>
          <strong>{pendingReviewsList.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>Overdue Assignments</span>
            <div className={`${styles.overviewIcon} ${styles.iconRed}`}>
              <AlertCircle size={16} />
            </div>
          </div>
          <strong>{overdueAssignmentsList.length}</strong>
        </div>

        <div className={styles.overviewCard}>
          <div className={styles.overviewTop}>
            <span>Avg. Student Progress</span>
            <div className={`${styles.overviewIcon} ${styles.iconBlue}`}>
              <TrendingUp size={16} />
            </div>
          </div>
          <strong>{avgStudentProgress}%</strong>
        </div>
      </section>

      {/* Tabs */}
      <nav className={styles.tabsBar} role="tablist" aria-label="Curator sections">
        {curatorTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const count =
            tab.id === "students"
              ? assignedStudents.length
              : tab.id === "reviews"
                ? pendingReviewsList.length
                : tab.id === "notifications"
                  ? unreadCuratorCount
                  : null;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              {tab.label}
              {count !== null && count > 0 && (
                <span className={styles.tabCount}>{count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: Personal Information */}
      {activeTab === "overview" && (
        <div className={styles.twoCol}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Personal Information</h2>
                <p>Account status and student capacity are managed by Admin</p>
              </div>
              <button
                type="button"
                className={adminStyles.smallButton}
                onClick={openEditProfile}
              >
                <Pencil size={13} />
                Edit
              </button>
            </div>

            <div className={styles.infoGrid}>
              <div className={styles.infoBox}>
                <span>Full Name</span>
                <strong>{currentCurator.name}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>Email (Read-Only)</span>
                <strong>{currentCurator.email}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>Phone</span>
                <strong>{currentCurator.phone || "—"}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>Specialization</span>
                <strong>{currentCurator.specialization}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>Account Status</span>
                <div style={{ marginTop: 2 }}>
                  <StatusBadge value={currentCurator.status} />
                </div>
              </div>
              <div className={styles.infoBox}>
                <span>Join Date</span>
                <strong>{currentCurator.joined}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>Target Region</span>
                <strong>{currentCurator.region}</strong>
              </div>
              <div className={styles.infoBox}>
                <span>Assigned Capacity</span>
                <strong>
                  {activeStudents.length} / {currentCurator.capacity} slots
                </strong>
              </div>
            </div>

            <div className={styles.bioBox}>
              <strong style={{ display: "block", marginBottom: 4, color: "#172b4d" }}>
                Curator Bio
              </strong>
              {currentCurator.bio || "No bio added yet."}
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Assigned Students Queue</h2>
                <p>Students in your mentorship roster</p>
              </div>
              <button
                type="button"
                className={adminStyles.viewAll}
                onClick={() => setActiveTab("students")}
              >
                All assigned students
              </button>
            </div>

            {assignedStudents.length === 0 ? (
              <div className={adminStyles.emptyState}>
                <Users size={28} />
                <h3>No students assigned</h3>
                <p>Assigned students will appear here.</p>
              </div>
            ) : (
              <div className={adminStyles.listStack}>
                {assignedStudents.slice(0, 5).map((stu) => {
                  const st = studentStatsMap[stu.id] || {
                    overdueCount: 0,
                    pendingReviewCount: 0,
                  };
                  return (
                    <div className={adminStyles.listRow} key={stu.id}>
                      <div className={adminStyles.personCell}>
                        <div className={adminStyles.avatarSm}>{stu.initials}</div>
                        <div className={adminStyles.personMeta}>
                          <Link
                            href={`/curator/students/${stu.id}`}
                            style={{ color: "#172b4d", textDecoration: "none", fontWeight: 650 }}
                          >
                            {stu.name}
                          </Link>
                          <span>
                            {stu.country} · {stu.major} · {stu.progress}% progress
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {st.overdueCount > 0 && (
                          <span className={`${adminStyles.badge} ${adminStyles.badgeDanger}`}>
                            {st.overdueCount} overdue
                          </span>
                        )}
                        {st.pendingReviewCount > 0 && (
                          <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                            {st.pendingReviewCount} to review
                          </span>
                        )}
                        <Link
                          href={`/curator/students/${stu.id}`}
                          className={adminStyles.smallButton}
                        >
                          Open
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: My Students */}
      {activeTab === "students" && (
        <section className={styles.cardFlush}>
          <div className={adminStyles.toolbar}>
            <div className={adminStyles.filterGroup}>
              {["All", "Active", "Archived"].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    studentStatusFilter === st ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setStudentStatusFilter(st)}
                >
                  {st}
                </button>
              ))}

              <select
                aria-label="Filter by admission cycle"
                className={adminStyles.selectInput}
                value={studentCycleFilter}
                onChange={(e) => setStudentCycleFilter(e.target.value)}
              >
                <option value="All">All Cycles</option>
                {uniqueCycles.map((cyc) => (
                  <option key={cyc} value={cyc}>
                    {cyc}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by attention needed"
                className={adminStyles.selectInput}
                value={studentIssueFilter}
                onChange={(e) => setStudentIssueFilter(e.target.value)}
              >
                <option value="All">All Tasks</option>
                <option value="Overdue">Has Overdue</option>
                <option value="PendingReview">Pending Review</option>
              </select>
            </div>

            <div className={adminStyles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Search student, country, major..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
              />
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className={adminStyles.emptyState}>
              <Users size={30} />
              <h3>No matching students</h3>
            </div>
          ) : (
            <div className={adminStyles.tableWrap}>
              <table className={adminStyles.table}>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Country</th>
                    <th>Major &amp; Cycle</th>
                    <th>Overall Progress</th>
                    <th>Overdue</th>
                    <th>Pending Review</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Profile</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((stu) => {
                    const st = studentStatsMap[stu.id] || {
                      overdueCount: 0,
                      pendingReviewCount: 0,
                    };
                    return (
                      <tr key={stu.id}>
                        <td>
                          <div className={adminStyles.personCell}>
                            <div className={adminStyles.avatarSm}>{stu.initials}</div>
                            <div className={adminStyles.personMeta}>
                              <Link
                                href={`/curator/students/${stu.id}`}
                                style={{
                                  color: "#172b4d",
                                  fontWeight: 650,
                                  textDecoration: "none",
                                }}
                              >
                                {stu.name}
                              </Link>
                              <span>{stu.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>{stu.country}</td>
                        <td>
                          <div className={adminStyles.personMeta}>
                            <strong>{stu.major}</strong>
                            <span>{stu.cycle}</span>
                          </div>
                        </td>
                        <td>
                          <div className={adminStyles.progressMiniWrap}>
                            <div className={adminStyles.progressMiniTrack}>
                              <div
                                className={adminStyles.progressMiniFill}
                                style={{ width: `${stu.progress}%` }}
                              />
                            </div>
                            <span className={adminStyles.progressMiniLabel}>
                              {stu.progress}%
                            </span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${adminStyles.badge} ${
                              st.overdueCount > 0
                                ? adminStyles.badgeDanger
                                : adminStyles.badgeSuccess
                            }`}
                          >
                            {st.overdueCount}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`${adminStyles.badge} ${
                              st.pendingReviewCount > 0
                                ? adminStyles.badgeBlue
                                : adminStyles.badgeMuted
                            }`}
                          >
                            {st.pendingReviewCount}
                          </span>
                        </td>
                        <td>
                          <StatusBadge value={stu.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Link
                            href={`/curator/students/${stu.id}`}
                            className={adminStyles.smallButton}
                          >
                            Open Profile
                            <ArrowUpRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Submissions & Reviews */}
      {activeTab === "reviews" && (
        <section className={styles.cardFlush}>
          <div className={adminStyles.panelHeader} style={{ padding: "20px 22px 0" }}>
            <div>
              <h2>Submissions &amp; Curator Review Queue</h2>
              <p>Inspect assigned student submissions and approve or request revisions</p>
            </div>
          </div>

          <div className={adminStyles.tableWrap}>
            <table className={adminStyles.table}>
              <thead>
                <tr>
                  <th>Assignment</th>
                  <th>Student</th>
                  <th>Attempts</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {curatorAssignments.map((asg) => {
                  const stuId = asg.studentId || asg.assignedStudentIds?.[0];
                  const stu = assignedStudents.find((s) => s.id === stuId);
                  return (
                    <tr key={asg.id}>
                      <td>
                        <div className={adminStyles.personMeta}>
                          <strong>{asg.title}</strong>
                          <span>{asg.category}</span>
                        </div>
                      </td>
                      <td>
                        {stu ? (
                          <Link
                            href={`/curator/students/${stu.id}`}
                            className={adminStyles.viewAll}
                          >
                            {stu.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{(asg.submissions || []).length} attempts</td>
                      <td>{asg.deadline}</td>
                      <td>
                        <StatusBadge value={asg.status} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={adminStyles.smallButton}
                          onClick={() => {
                            setReviewTarget(asg);
                            setReviewFeedback(asg.feedback || "");
                          }}
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: My Activity */}
      {activeTab === "activity" && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h2>My Activity</h2>
              <p>Recent reviews, assignments, goals, deadlines, and feedback</p>
            </div>
          </div>

          <div className={adminStyles.filterGroup} style={{ marginBottom: 16 }}>
            {activityFilters.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`${adminStyles.filterPill} ${
                  activityFilter === f.id ? adminStyles.filterPillActive : ""
                }`}
                onClick={() => setActivityFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {curatorActivities.length === 0 ? (
            <div className={adminStyles.emptyState}>
              <History size={28} />
              <h3>No activity in this category</h3>
            </div>
          ) : (
            <div className={adminStyles.listStack}>
              {curatorActivities.map((act) => {
                const stu = assignedStudents.find((s) => s.id === act.studentId);
                return (
                  <div className={adminStyles.listRow} key={act.id}>
                    <div className={adminStyles.personMeta}>
                      <strong>
                        {act.actor}{" "}
                        <span style={{ fontWeight: 400, color: "#475569" }}>
                          {act.action}
                        </span>
                      </strong>
                      <span>
                        {act.time}
                        {stu && (
                          <>
                            {" · "}
                            <Link
                              href={`/curator/students/${stu.id}`}
                              style={{ color: "#1769ea", textDecoration: "none", fontWeight: 600 }}
                            >
                              {stu.name}
                            </Link>
                          </>
                        )}
                      </span>
                    </div>
                    <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                      {act.category || act.type}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 5: Notifications */}
      {activeTab === "notifications" && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <h2>Curator Notifications</h2>
              <p>Submissions, overdue alerts, and deadline changes for your students</p>
            </div>
            <button
              type="button"
              className={adminStyles.secondaryButton}
              disabled={unreadCuratorCount === 0}
              onClick={() =>
                markAllNotificationsRead((n) =>
                  curatorNotifications.some((cn) => cn.id === n.id),
                )
              }
            >
              <CheckCheck size={15} />
              Mark All as Read
            </button>
          </div>

          <div className={adminStyles.filterGroup} style={{ marginBottom: 16 }}>
            {["All", "Unread", "New Feedback", "Overdue", "Deadline Changed"].map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`${adminStyles.filterPill} ${
                    notifFilter === tab ? adminStyles.filterPillActive : ""
                  }`}
                  onClick={() => setNotifFilter(tab)}
                >
                  {tab}
                </button>
              ),
            )}
          </div>

          <div className={adminStyles.listStack}>
            {curatorNotifications.map((n) => (
              <div
                className={adminStyles.listRow}
                key={n.id}
                style={{
                  background: n.read ? "#ffffff" : "#f4f8ff",
                  borderColor: n.read ? "#eef2f8" : "#cfe0ff",
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                    {!n.read && (
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#1769ea" }} />
                    )}
                    <strong style={{ fontSize: 13.5, color: "#172b4d" }}>
                      {n.title}
                    </strong>
                    <StatusBadge value={n.type} />
                  </div>
                  <p style={{ margin: "0 0 6px", fontSize: 12.5, color: "#475569" }}>
                    {n.message}
                  </p>
                  <span style={{ fontSize: 11.5, color: "#94a3b8" }}>{n.sentAt}</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {n.studentId && myStudentIds.has(n.studentId) && (
                    <Link
                      href={`/curator/students/${n.studentId}`}
                      className={adminStyles.smallButton}
                      onClick={() => markNotificationRead(n.id, true)}
                    >
                      Open
                      <ArrowUpRight size={13} />
                    </Link>
                  )}
                  {!n.read && (
                    <button
                      type="button"
                      className={adminStyles.smallButton}
                      onClick={() => markNotificationRead(n.id, true)}
                    >
                      <Check size={13} />
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 6: Settings */}
      {activeTab === "settings" && (
        <div className={styles.twoCol}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Edit My Profile &amp; Language</h2>
                <p>Personal details, photo, and language preferences</p>
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>Profile Photo</label>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  className={styles.avatarWrap}
                  style={{ width: 56, height: 56, borderRadius: 14, fontSize: 18 }}
                >
                  {currentCurator.photoUrl ? (
                    <img
                      src={currentCurator.photoUrl}
                      alt={currentCurator.name}
                      className={styles.avatarImg}
                    />
                  ) : (
                    currentCurator.initials
                  )}
                </div>
                <label className={adminStyles.secondaryButton} style={{ cursor: "pointer" }}>
                  <Camera size={15} />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    style={{ display: "none" }}
                  />
                </label>
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  onClick={openEditProfile}
                >
                  <Pencil size={13} />
                  Edit Profile
                </button>
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>
                <Languages size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                Interface Language
              </label>
              <select
                value={currentCurator.language || "English"}
                onChange={(e) =>
                  updateCurator(currentCurator.id, { language: e.target.value })
                }
              >
                <option value="English">English (US)</option>
                <option value="Русский">Русский (RU)</option>
                <option value="Кыргызча">Кыргызча (KG)</option>
              </select>
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <h2>Notification Preferences</h2>
                <p>Manage personal alerts for your assigned students</p>
              </div>
            </div>

            <div className={adminStyles.listStack}>
              {[
                {
                  key: "newSubmissions",
                  title: "New Student Submissions",
                  desc: "Alert when an assigned student uploads or resubmits work.",
                },
                {
                  key: "overdueAlerts",
                  title: "Overdue Escalations",
                  desc: "Highlight missed deadlines in your curator inbox.",
                },
                {
                  key: "deadlineReminders",
                  title: "Upcoming Deadline Digest",
                  desc: "Notify 72 hours before assigned student milestones fall due.",
                },
                {
                  key: "goalReviewRequests",
                  title: "Goal Completion Requests",
                  desc: "Notify when a student requests confirmation of a goal.",
                },
              ].map((item) => (
                <div className={adminStyles.listRow} key={item.key}>
                  <div className={adminStyles.personMeta}>
                    <strong>{item.title}</strong>
                    <span>{item.desc}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(langPrefs[item.key])}
                    className={`${adminStyles.toggleSwitch} ${
                      langPrefs[item.key] ? adminStyles.toggleOn : ""
                    }`}
                    onClick={() => togglePref(item.key)}
                  >
                    <span className={adminStyles.toggleKnob} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Edit Own Profile Modal (Status & Capacity locked to Admin) */}
      {showEditModal && (
        <Modal
          title="Edit My Curator Profile"
          subtitle="Email, account status, and capacity are managed by Admin."
          onClose={() => setShowEditModal(false)}
          maxWidth={520}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateCurator(currentCurator.id, profileForm);
              setShowEditModal(false);
            }}
          >
            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Full Name *</label>
                <input
                  required
                  value={profileForm.name}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, name: e.target.value }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Phone</label>
                <input
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, phone: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formGrid}>
              <div className={adminStyles.formField}>
                <label>Specialization</label>
                <input
                  value={profileForm.specialization}
                  onChange={(e) =>
                    setProfileForm((p) => ({
                      ...p,
                      specialization: e.target.value,
                    }))
                  }
                />
              </div>
              <div className={adminStyles.formField}>
                <label>Region</label>
                <input
                  value={profileForm.region}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, region: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className={adminStyles.formField}>
              <label>Bio</label>
              <textarea
                value={profileForm.bio}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, bio: e.target.value }))
                }
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setShowEditModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={adminStyles.primaryButton}>
                Save Changes
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Review Submission Modal */}
      {reviewTarget && (
        <Modal
          title={`Review: ${reviewTarget.title}`}
          subtitle={`Deadline: ${reviewTarget.deadline}`}
          onClose={() => setReviewTarget(null)}
          maxWidth={620}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(reviewTarget.submissions || []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                No student submission uploaded yet.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 220, overflowY: "auto" }}>
                {reviewTarget.submissions.map((sub) => (
                  <div
                    key={sub.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: "#f8fafd",
                      border: "1px solid #e8edf5",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#64748b", marginBottom: 6 }}>
                      <strong>Attempt #{sub.attemptNumber}</strong>
                      <span>{sub.submittedAt}</span>
                    </div>
                    <p style={{ margin: "0 0 6px", fontSize: 13, color: "#1e293b" }}>
                      {sub.text || "No text response."}
                    </p>
                    {sub.externalLink && (
                      <a
                        href={sub.externalLink}
                        target="_blank"
                        rel="noreferrer"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#1769ea" }}
                      >
                        <ExternalLink size={12} /> {sub.externalLink}
                      </a>
                    )}
                    {(sub.attachments || []).length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                        {sub.attachments.map((att) => (
                          <span key={att.id} className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                            <FileText size={11} style={{ marginRight: 4 }} />
                            {att.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className={adminStyles.formField} style={{ marginBottom: 0 }}>
              <label>Curator Feedback</label>
              <textarea
                value={reviewFeedback}
                onChange={(e) => setReviewFeedback(e.target.value)}
                placeholder="Write constructive feedback..."
              />
            </div>

            <div className={adminStyles.modalActions}>
              <button
                type="button"
                className={adminStyles.secondaryButton}
                onClick={() => setReviewTarget(null)}
              >
                Close
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
                style={{ background: "#dc5252" }}
                onClick={() => {
                  reviewAssignment(reviewTarget.id, {
                    decision: "Revision Required",
                    feedback: reviewFeedback,
                    reviewerName: currentCurator.name,
                  });
                  setReviewTarget(null);
                }}
              >
                Request Revision
              </button>
              <button
                type="button"
                className={adminStyles.primaryButton}
                style={{ background: "#199565" }}
                onClick={() => {
                  reviewAssignment(reviewTarget.id, {
                    decision: "Approved",
                    feedback: reviewFeedback || "Approved by curator.",
                    reviewerName: currentCurator.name,
                  });
                  setReviewTarget(null);
                }}
              >
                Approve
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
