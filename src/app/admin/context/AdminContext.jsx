"use client";

import { createContext, useContext, useMemo, useState } from "react";
import {
  initialActivities,
  initialAssignments,
  initialCurators,
  initialDeadlines,
  initialGoals,
  initialNotifications,
  initialResources,
  initialSettings,
  initialStudents,
} from "../data/mockAdminData";

const AdminContext = createContext(null);

export function getInitials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AdminProvider({ children }) {
  const [students, setStudents] = useState(initialStudents);
  const [curators, setCurators] = useState(initialCurators);
  const [assignments, setAssignments] = useState(initialAssignments);
  const [goals, setGoals] = useState(initialGoals);
  const [resources, setResources] = useState(initialResources);
  const [deadlines, setDeadlines] = useState(initialDeadlines);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [activities, setActivities] = useState(initialActivities);
  const [settings, setSettings] = useState(initialSettings);
  const [toast, setToast] = useState(null);

  function showToast(message, type = "success") {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }

  function logActivity(actor, action, type = "system", studentId = null) {
    setActivities((prev) => [
      {
        id: `act-${Date.now()}`,
        studentId,
        actor,
        action,
        time: "Just now",
        type,
      },
      ...prev.slice(0, 24),
    ]);
  }

  // Students CRUD & Profile Helpers
  function addStudent(payload) {
    const newStudent = {
      id: `stu-${Date.now()}`,
      initials: getInitials(payload.name),
      phone: "+996 700 000 000",
      city: "Bishkek",
      grade: "Grade 11",
      gpa: "3.80 / 4.0",
      satScore: "—",
      ieltsScore: "—",
      group: settings.groups[0]?.name || "Onboarding Cohort",
      progress: Number(payload.progress ?? 10),
      status: payload.status || "Active",
      joinedDate: new Date().toISOString().slice(0, 10),
      attentionReason: payload.curatorId ? "" : "No curator assigned",
      universities: [],
      documents: [],
      internalNotes: [],
      ...payload,
      curatorId: payload.curatorId || null,
    };
    setStudents((prev) => [newStudent, ...prev]);
    logActivity(
      settings.adminName,
      `added student ${newStudent.name}`,
      "student",
      newStudent.id,
    );
    showToast(`Student ${newStudent.name} added`);
  }

  function updateStudent(id, updates) {
    setStudents((prev) =>
      prev.map((student) => {
        if (student.id !== id) return student;
        const nextCurator =
          updates.curatorId !== undefined ? updates.curatorId : student.curatorId;
        return {
          ...student,
          ...updates,
          initials: updates.name ? getInitials(updates.name) : student.initials,
          attentionReason:
            updates.attentionReason !== undefined
              ? updates.attentionReason
              : nextCurator
                ? student.attentionReason === "No curator assigned"
                  ? ""
                  : student.attentionReason
                : "No curator assigned",
        };
      }),
    );
    showToast("Student profile updated");
  }

  function assignCuratorToStudent(studentId, curatorId) {
    const student = students.find((s) => s.id === studentId);
    const curator = curators.find((c) => c.id === curatorId);

    setStudents((prev) =>
      prev.map((item) =>
        item.id === studentId
          ? {
              ...item,
              curatorId: curatorId || null,
              attentionReason: curatorId
                ? item.attentionReason === "No curator assigned"
                  ? ""
                  : item.attentionReason
                : "No curator assigned",
            }
          : item,
      ),
    );

    if (student && curator) {
      logActivity(
        settings.adminName,
        `assigned ${curator.name} to ${student.name}`,
        "student",
        student.id,
      );
      showToast(`Assigned ${curator.name} to ${student.name}`);
    } else if (student) {
      showToast(`Curator unassigned from ${student.name}`);
    }
  }

  function toggleStudentStatus(studentId) {
    const target = students.find((s) => s.id === studentId);
    if (!target) return;
    const nextStatus = target.status === "Active" ? "Archived" : "Active";
    updateStudent(studentId, { status: nextStatus });
    logActivity(
      settings.adminName,
      `${nextStatus === "Archived" ? "archived" : "restored"} ${target.name}`,
      "student",
      studentId,
    );
  }

  function addStudentNote(studentId, text) {
    if (!text.trim()) return;
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              internalNotes: [
                {
                  id: `note-${Date.now()}`,
                  author: settings.adminName,
                  role: "Admin",
                  createdAt: new Date().toISOString().slice(0, 10),
                  text: text.trim(),
                },
                ...(s.internalNotes || []),
              ],
            }
          : s,
      ),
    );
    logActivity(settings.adminName, "added an internal note", "student", studentId);
    showToast("Internal note saved");
  }

  function addStudentUniversity(studentId, university) {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              universities: [
                { id: `uni-${Date.now()}`, ...university },
                ...(s.universities || []),
              ],
            }
          : s,
      ),
    );
    showToast("University added to shortlist");
  }

  function addStudentDocument(studentId, doc) {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              documents: [
                {
                  id: `doc-${Date.now()}`,
                  uploadedAt: new Date().toISOString().slice(0, 10),
                  status: "Pending",
                  ...doc,
                },
                ...(s.documents || []),
              ],
            }
          : s,
      ),
    );
    showToast("Document record added");
  }

  // Curators CRUD
  function addCurator(payload) {
    const newCurator = {
      id: `cur-${Date.now()}`,
      initials: getInitials(payload.name),
      phone: "+1 (555) 010-0000",
      bio: "WISE admissions mentor supporting international applicants.",
      capacity: Number(payload.capacity || 8),
      status: payload.status || "Active",
      joined: new Date().toISOString().slice(0, 10),
      rating: 4.8,
      ...payload,
    };
    setCurators((prev) => [newCurator, ...prev]);
    logActivity(settings.adminName, `added curator ${newCurator.name}`, "system");
    showToast(`Curator ${newCurator.name} added`);
  }

  function updateCurator(id, updates) {
    setCurators((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              ...updates,
              capacity:
                updates.capacity !== undefined
                  ? Number(updates.capacity)
                  : c.capacity,
              initials: updates.name ? getInitials(updates.name) : c.initials,
            }
          : c,
      ),
    );
    showToast("Curator updated");
  }

  function assignStudentsToCurator(curatorId, studentIds) {
    const curator = curators.find((c) => c.id === curatorId);
    setStudents((prev) =>
      prev.map((s) => {
        if (studentIds.includes(s.id)) {
          return {
            ...s,
            curatorId,
            attentionReason:
              s.attentionReason === "No curator assigned" ? "" : s.attentionReason,
          };
        }
        if (s.curatorId === curatorId && !studentIds.includes(s.id)) {
          return {
            ...s,
            curatorId: null,
            attentionReason: "No curator assigned",
          };
        }
        return s;
      }),
    );
    if (curator) {
      logActivity(
        settings.adminName,
        `updated student roster for ${curator.name}`,
        "system",
      );
      showToast(`Updated assigned students for ${curator.name}`);
    }
  }

  // Assignments CRUD
  function addAssignment(payload) {
    const newAssignment = {
      id: `asg-${Date.now()}`,
      description: "",
      status: payload.status || "Assigned",
      priority: payload.priority || "Medium",
      assignedStudentIds: payload.assignedStudentIds || [],
      submittedAt: "",
      submissionText: "",
      submissionFile: "",
      feedback: "",
      archived: false,
      ...payload,
    };
    setAssignments((prev) => [newAssignment, ...prev]);
    logActivity(
      settings.adminName,
      `created assignment "${newAssignment.title}"`,
      "assignment",
    );
    showToast("Assignment created");
  }

  function updateAssignment(id, updates) {
    setAssignments((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item)),
    );
    logActivity(settings.adminName, "updated assignment", "review");
    showToast("Assignment updated");
  }

  function archiveAssignment(id, archived = true) {
    setAssignments((prev) =>
      prev.map((item) => (item.id === id ? { ...item, archived } : item)),
    );
    showToast(archived ? "Assignment archived" : "Assignment restored");
  }

  // Goals CRUD
  function addGoal(payload) {
    const progress = Number(payload.progress ?? 0);
    const newGoal = {
      id: `goal-${Date.now()}`,
      stage: "Discovery",
      priority: "Medium",
      notes: "",
      ...payload,
      progress,
      status:
        payload.status ||
        (progress === 100
          ? "Completed"
          : progress > 0
            ? "In Progress"
            : "Not Started"),
    };
    setGoals((prev) => [newGoal, ...prev]);
    logActivity(
      settings.adminName,
      `added goal "${newGoal.title}"`,
      "student",
      newGoal.studentId,
    );
    showToast("Goal added");
  }

  function updateGoal(id, updates) {
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== id) return g;
        const progress =
          updates.progress !== undefined ? Number(updates.progress) : g.progress;
        const status =
          updates.status ||
          (progress === 100
            ? "Completed"
            : progress > 0
              ? "In Progress"
              : "Not Started");
        return { ...g, ...updates, progress, status };
      }),
    );
    showToast("Goal updated");
  }

  // Resources CRUD
  function addResource(payload) {
    setResources((prev) => [
      {
        id: `res-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        visibility: payload.visibility || "Published",
        audienceType: payload.audienceType || "All Students",
        audienceTarget: payload.audienceTarget || "All Students",
        ...payload,
      },
      ...prev,
    ]);
    logActivity(
      settings.adminName,
      `published resource "${payload.title}"`,
      "resource",
    );
    showToast("Resource created");
  }

  function updateResource(id, updates) {
    setResources((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              ...updates,
              date: new Date().toISOString().slice(0, 10),
            }
          : item,
      ),
    );
    showToast("Resource updated");
  }

  function deleteResource(id) {
    setResources((prev) => prev.filter((item) => item.id !== id));
    showToast("Resource deleted");
  }

  // Deadlines CRUD
  function addDeadline(payload) {
    setDeadlines((prev) => [
      {
        id: `dl-${Date.now()}`,
        completed: false,
        urgent: Boolean(payload.urgent),
        notes: "",
        ...payload,
      },
      ...prev,
    ]);
    logActivity(
      settings.adminName,
      `scheduled deadline "${payload.title}"`,
      "alert",
      payload.studentId,
    );
    showToast("Deadline scheduled");
  }

  function updateDeadline(id, updates) {
    setDeadlines((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...updates } : d)),
    );
    showToast("Deadline updated");
  }

  function toggleDeadlineComplete(id) {
    setDeadlines((prev) =>
      prev.map((d) => (d.id === id ? { ...d, completed: !d.completed } : d)),
    );
    showToast("Deadline status updated");
  }

  function deleteDeadline(id) {
    setDeadlines((prev) => prev.filter((d) => d.id !== id));
    showToast("Deadline deleted");
  }

  // Notifications
  function markNotificationRead(id, read = true) {
    setNotifications((prev) =>
      prev.map((n) => {
        if (n.id !== id) return n;
        const nextReadCount = read
          ? n.totalRecipients
          : Math.max(0, n.readCount - 1);
        return {
          ...n,
          read,
          readCount: nextReadCount,
          status:
            nextReadCount >= n.totalRecipients
              ? "Read"
              : nextReadCount > 0
                ? "Partially Read"
                : "Unread",
        };
      }),
    );
  }

  function markAllNotificationsRead() {
    setNotifications((prev) =>
      prev.map((n) => ({
        ...n,
        read: true,
        readCount: n.totalRecipients,
        status: "Read",
      })),
    );
    showToast("All notifications marked as read");
  }

  function deleteNotification(id) {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    showToast("Notification deleted");
  }

  function sendNotification(payload) {
    const activeCount = students.filter((s) => s.status === "Active").length;
    const totalRecipients =
      payload.recipientType === "All Students"
        ? activeCount
        : payload.recipientType === "All Curators"
          ? curators.filter((c) => c.status === "Active").length
          : payload.recipientType === "Group"
            ? Math.max(
                1,
                students.filter(
                  (s) => s.status === "Active" && s.group === payload.recipientLabel,
                ).length,
              )
            : 1;

    const newNotif = {
      id: `notif-${Date.now()}`,
      sentAt: "2026-12-01 21:48",
      totalRecipients,
      readCount: 0,
      status: "Unread",
      read: false,
      ...payload,
    };
    setNotifications((prev) => [newNotif, ...prev]);
    logActivity(
      settings.adminName,
      `sent ${payload.type} "${payload.title}" to ${payload.recipientLabel}`,
      "system",
    );
    showToast(`Notification sent to ${payload.recipientLabel}`);
  }

  // Settings
  function updateSettings(updates) {
    setSettings((prev) => ({ ...prev, ...updates }));
    showToast("Settings saved");
  }

  // Derived Metrics
  const metrics = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === "Active");
    const archivedStudents = students.filter((s) => s.status === "Archived");
    const studentsWithoutCurator = activeStudents.filter((s) => !s.curatorId);
    const activeAssignments = assignments.filter((a) => !a.archived);
    const pendingAssignments = activeAssignments.filter((a) =>
      ["Submitted", "Under Review", "Revision Required"].includes(a.status),
    );
    const overdueAssignments = activeAssignments.filter(
      (a) => a.status === "Overdue",
    );
    const upcomingDeadlinesList = deadlines.filter((d) => !d.completed);
    const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

    const avgProgress =
      activeStudents.length > 0
        ? Math.round(
            activeStudents.reduce((sum, s) => sum + s.progress, 0) /
              activeStudents.length,
          )
        : 0;

    return {
      totalStudents: students.length,
      activeStudentsCount: activeStudents.length,
      archivedStudentsCount: archivedStudents.length,
      totalCurators: curators.length,
      studentsWithoutCuratorCount: studentsWithoutCurator.length,
      pendingAssignmentsCount: pendingAssignments.length,
      overdueAssignmentsCount: overdueAssignments.length,
      upcomingDeadlinesCount: upcomingDeadlinesList.length,
      unreadNotificationsCount,
      avgProgress,
    };
  }, [students, curators, assignments, deadlines, notifications]);

  const value = {
    students,
    curators,
    assignments,
    goals,
    resources,
    deadlines,
    notifications,
    activities,
    settings,
    metrics,
    toast,
    showToast,
    addStudent,
    updateStudent,
    assignCuratorToStudent,
    toggleStudentStatus,
    addStudentNote,
    addStudentUniversity,
    addStudentDocument,
    addCurator,
    updateCurator,
    assignStudentsToCurator,
    addAssignment,
    updateAssignment,
    archiveAssignment,
    addGoal,
    updateGoal,
    addResource,
    updateResource,
    deleteResource,
    addDeadline,
    updateDeadline,
    toggleDeadlineComplete,
    deleteDeadline,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    sendNotification,
    updateSettings,
  };

  return (
    <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
  );
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdmin must be used within AdminProvider");
  }
  return ctx;
}
