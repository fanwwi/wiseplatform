"use client";

import { createContext, useContext, useMemo, useState } from "react";
import {
  initialActivities,
  initialAssignments,
  initialCurators,
  initialDeadlines,
  initialGoalTemplates,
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
  const [goalTemplates, setGoalTemplates] = useState(initialGoalTemplates);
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

  function logActivity(actor, action, type = "system") {
    setActivities((prev) => [
      {
        id: `act-${Date.now()}`,
        actor,
        action,
        time: "Just now",
        type,
      },
      ...prev.slice(0, 14),
    ]);
  }

  // Students CRUD
  function addStudent(payload) {
    const newStudent = {
      id: `stu-${Date.now()}`,
      initials: getInitials(payload.name),
      progress: Number(payload.progress ?? 10),
      status: payload.status || "Active",
      joinedDate: new Date().toISOString().slice(0, 10),
      attentionReason: payload.curatorId ? "" : "No curator assigned",
      ...payload,
      curatorId: payload.curatorId || null,
    };
    setStudents((prev) => [newStudent, ...prev]);
    logActivity(settings.adminName, `added student ${newStudent.name}`, "student");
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
    showToast("Student record updated");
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
    );
  }

  // Curators CRUD
  function addCurator(payload) {
    const newCurator = {
      id: `cur-${Date.now()}`,
      initials: getInitials(payload.name),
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
              initials: updates.name ? getInitials(updates.name) : c.initials,
            }
          : c,
      ),
    );
    showToast("Curator profile updated");
  }

  // Assignments CRUD
  function addAssignment(payload) {
    const newAssignment = {
      id: `asg-${Date.now()}`,
      status: payload.status || "In Progress",
      priority: payload.priority || "Medium",
      submittedAt: "",
      feedback: "",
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
    logActivity(settings.adminName, "updated assignment review status", "review");
    showToast("Assignment updated");
  }

  function deleteAssignment(id) {
    setAssignments((prev) => prev.filter((item) => item.id !== id));
    showToast("Assignment removed");
  }

  // Goals & Templates
  function addGoal(payload) {
    const newGoal = {
      id: `goal-${Date.now()}`,
      progress: Number(payload.progress ?? 0),
      status:
        Number(payload.progress) === 100
          ? "Completed"
          : Number(payload.progress) > 0
            ? "In Progress"
            : "Not Started",
      ...payload,
    };
    setGoals((prev) => [newGoal, ...prev]);
    logActivity(settings.adminName, `added goal "${newGoal.title}"`, "student");
    showToast("Goal added to student plan");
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
    showToast("Goal progress updated");
  }

  function addGoalTemplate(payload) {
    setGoalTemplates((prev) => [
      {
        id: `tpl-${Date.now()}`,
        activeStudentsUsing: 0,
        defaultWeeks: Number(payload.defaultWeeks || 4),
        ...payload,
      },
      ...prev,
    ]);
    showToast("Goal template created");
  }

  // Resources
  function addResource(payload) {
    setResources((prev) => [
      {
        id: `res-${Date.now()}`,
        views: 0,
        updatedAt: new Date().toISOString().slice(0, 10),
        featured: Boolean(payload.featured),
        status: payload.status || "Published",
        ...payload,
      },
      ...prev,
    ]);
    logActivity(settings.adminName, `published resource "${payload.title}"`, "resource");
    showToast("Resource added");
  }

  function updateResource(id, updates) {
    setResources((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              ...updates,
              updatedAt: new Date().toISOString().slice(0, 10),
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

  // Deadlines
  function addDeadline(payload) {
    setDeadlines((prev) => [
      {
        id: `dl-${Date.now()}`,
        completed: false,
        urgent: Boolean(payload.urgent),
        ...payload,
      },
      ...prev,
    ]);
    logActivity(settings.adminName, `scheduled deadline "${payload.title}"`, "alert");
    showToast("Deadline added");
  }

  function toggleDeadlineComplete(id) {
    setDeadlines((prev) =>
      prev.map((d) => (d.id === id ? { ...d, completed: !d.completed } : d)),
    );
    showToast("Deadline status updated");
  }

  function deleteDeadline(id) {
    setDeadlines((prev) => prev.filter((d) => d.id !== id));
    showToast("Deadline removed");
  }

  // Notifications
  function markNotificationRead(id, read = true) {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read } : n)),
    );
  }

  function markAllNotificationsRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    showToast("All notifications marked as read");
  }

  function deleteNotification(id) {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    showToast("Notification dismissed");
  }

  function sendNotification(payload) {
    const newNotif = {
      id: `notif-${Date.now()}`,
      timestamp: "Just now",
      read: false,
      ...payload,
    };
    setNotifications((prev) => [newNotif, ...prev]);
    logActivity(
      settings.adminName,
      `sent announcement "${payload.title}" to ${payload.target}`,
      "system",
    );
    showToast(`Notification sent to ${payload.target}`);
  }

  // Settings
  function updateSettings(updates) {
    setSettings((prev) => ({ ...prev, ...updates }));
    showToast("Settings saved");
  }

  // Derived Metrics for Dashboard & Sidebar Badges
  const metrics = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === "Active");
    const archivedStudents = students.filter((s) => s.status === "Archived");
    const studentsWithoutCurator = activeStudents.filter((s) => !s.curatorId);
    const pendingAssignments = assignments.filter(
      (a) => a.status === "Pending Review" || a.status === "Needs Revision",
    );
    const overdueAssignments = assignments.filter((a) => a.status === "Overdue");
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
    goalTemplates,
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
    addCurator,
    updateCurator,
    addAssignment,
    updateAssignment,
    deleteAssignment,
    addGoal,
    updateGoal,
    addGoalTemplate,
    addResource,
    updateResource,
    deleteResource,
    addDeadline,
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
