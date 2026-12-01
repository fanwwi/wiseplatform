"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  initialActivities,
  initialAssignmentHistory,
  initialAssignments,
  initialAssignmentTemplates,
  initialCurators,
  initialDeadlines,
  initialGoals,
  initialNotifications,
  initialResources,
  initialSettings,
  initialStudents,
} from "../data/mockAdminData";
import {
  canAccessStudent,
  hasPermission,
  PERMISSIONS,
  ROLES,
} from "./permissions";

const SESSION_STORAGE_KEY = "wise_auth_session";

const emptySubscribe = () => () => {};

function readStoredSession() {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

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

export function calculateWeightedGoalProgress(studentGoals = [], fallback = 0) {
  if (!studentGoals || studentGoals.length === 0) return fallback;
  const totalWeight = studentGoals.reduce(
    (sum, g) => sum + Number(g.weight || 0),
    0,
  );
  if (totalWeight <= 0) {
    const completed = studentGoals.filter((g) => g.status === "Completed").length;
    return Math.round((completed / studentGoals.length) * 100);
  }
  const completedWeight = studentGoals
    .filter((g) => g.status === "Completed")
    .reduce((sum, g) => sum + Number(g.weight || 0), 0);
  return Math.round((completedWeight / totalWeight) * 100);
}

export function computeDaysLate(deadlineIso, submittedIso, todayIso = "2026-12-01") {
  if (!deadlineIso) return 0;
  const refIso = submittedIso || todayIso;
  const dl = new Date(`${deadlineIso}T12:00:00`);
  const ref = new Date(`${refIso}T12:00:00`);
  const diff = Math.ceil((ref - dl) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
}

export function AdminProvider({ children }) {
  const existing = useContext(AdminContext);
  if (existing) {
    return <>{children}</>;
  }
  return <WiseStateRoot>{children}</WiseStateRoot>;
}

export function WiseStateRoot({ children }) {
  const [rawStudents, setRawStudents] = useState(initialStudents);
  const [curators, setCurators] = useState(initialCurators);
  const [assignmentTemplates, setAssignmentTemplates] = useState(
    initialAssignmentTemplates,
  );
  const [assignments, setAssignments] = useState(initialAssignments);
  const [assignmentHistory, setAssignmentHistory] = useState(
    initialAssignmentHistory,
  );
  const [goals, setGoals] = useState(initialGoals);
  const [resources, setResources] = useState(initialResources);
  const [deadlines, setDeadlines] = useState(initialDeadlines);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [activities, setActivities] = useState(initialActivities);
  const [settings, setSettings] = useState(initialSettings);
  const [toast, setToast] = useState(null);
  const [authSession, setAuthSession] = useState(readStoredSession);
  const authReady = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  function persistSession(nextSession) {
    setAuthSession(nextSession);
    try {
      if (nextSession) {
        window.localStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify(nextSession),
        );
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function loginWithRole(role, id = "") {
    if (role === ROLES.ADMIN) {
      const next = { role: ROLES.ADMIN, email: settings.adminEmail };
      persistSession(next);
      return next;
    }
    if (role === ROLES.CURATOR) {
      const cur =
        curators.find((c) => c.id === id) ||
        curators.find((c) => c.status === "Active") ||
        curators[0];
      if (!cur) return null;
      const next = {
        role: ROLES.CURATOR,
        curatorId: cur.id,
        email: cur.email,
      };
      persistSession(next);
      return next;
    }
    if (role === ROLES.STUDENT) {
      const stu =
        rawStudents.find((s) => s.id === id) ||
        rawStudents.find((s) => s.id === "stu-1") ||
        rawStudents[0];
      const next = {
        role: ROLES.STUDENT,
        studentId: stu?.id || "stu-1",
        email: stu?.email || "",
      };
      persistSession(next);
      return next;
    }
    return null;
  }

  function loginWithEmail(emailInput) {
    const clean = (emailInput || "").trim().toLowerCase();
    if (!clean) return { ok: false, error: "Please enter your email address." };

    if (clean === settings.adminEmail.toLowerCase()) {
      const session = loginWithRole(ROLES.ADMIN);
      return { ok: true, session };
    }

    const matchedCurator = curators.find(
      (c) => c.email.toLowerCase() === clean,
    );
    if (matchedCurator) {
      if (matchedCurator.status === "Inactive") {
        return {
          ok: false,
          error: "This curator account is deactivated. Contact the WISE Admin.",
        };
      }
      const session = loginWithRole(ROLES.CURATOR, matchedCurator.id);
      return { ok: true, session };
    }

    const matchedStudent = rawStudents.find(
      (s) => s.email.toLowerCase() === clean,
    );
    if (matchedStudent) {
      const session = loginWithRole(ROLES.STUDENT, matchedStudent.id);
      return { ok: true, session };
    }

    return {
      ok: false,
      error:
        "Account not found. Try admin@wise.edu, sarah.johnson@wise.edu, or alex.morgan@student.wise.edu.",
    };
  }

  function ensureWorkspaceSession(defaultRole, defaultId = "") {
    if (!authReady) return null;
    if (authSession) return authSession;
    return loginWithRole(defaultRole, defaultId);
  }

  function logout() {
    persistSession(null);
  }

  const currentCurator = useMemo(() => {
    if (authSession?.role !== ROLES.CURATOR) return null;
    return curators.find((c) => c.id === authSession.curatorId) || null;
  }, [authSession, curators]);

  function requireAdmin(actionLabel = "perform this action") {
    if (authSession && !hasPermission(authSession, PERMISSIONS.ACCESS_ADMIN_PANEL)) {
      showToast(`Permission denied: Admin only (${actionLabel})`, "warning");
      return false;
    }
    return true;
  }

  function requireStudentAccess(studentId) {
    if (!authSession || authSession.role === ROLES.ADMIN) return true;
    const stu = rawStudents.find((s) => s.id === studentId);
    if (!canAccessStudent(authSession, stu)) {
      showToast("Access denied: student is not assigned to your account", "warning");
      return false;
    }
    return true;
  }

  const students = useMemo(
    () =>
      rawStudents.map((stu) => {
        const stuGoals = goals.filter((g) => g.studentId === stu.id);
        const weighted = calculateWeightedGoalProgress(stuGoals, stu.progress);
        return {
          ...stu,
          progress: weighted,
          goalsCount: stuGoals.length,
          completedGoalsCount: stuGoals.filter((g) => g.status === "Completed")
            .length,
        };
      }),
    [rawStudents, goals],
  );

  function showToast(message, type = "success") {
    const id = Date.now() + Math.random();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  }

  function logActivity(
    actor,
    action,
    type = "system",
    studentId = null,
    curatorId = "",
    category = "",
  ) {
    setActivities((prev) => [
      {
        id: `act-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        studentId,
        curatorId,
        actor,
        action,
        time: "Just now",
        type,
        category: category || type,
      },
      ...prev.slice(0, 60),
    ]);
  }

  function emitNotification({
    title,
    message,
    type,
    targetRole = "Student",
    studentId = "",
    curatorId = "",
    relatedType = "",
    relatedId = "",
    targetHref = "",
    adminHref = "",
    recipientType = "Individual Student",
    recipientLabel = "",
  }) {
    const nowLabel = "2026-12-01 22:45";
    const newNotif = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title,
      message,
      type,
      targetRole,
      studentId,
      curatorId,
      relatedType,
      relatedId,
      targetHref,
      adminHref,
      recipientType,
      recipientLabel: recipientLabel || "Student",
      totalRecipients: 1,
      readCount: 0,
      sentAt: nowLabel,
      status: "Unread",
      read: false,
    };
    setNotifications((prev) => [newNotif, ...prev]);
  }

  // Students CRUD & Profile Helpers
  function addStudent(payload) {
    if (!requireAdmin("create student")) return;
    const newStudent = {
      id: `stu-${Date.now()}`,
      initials: getInitials(payload.name),
      photoUrl: "",
      phone: "+996 700 000 000",
      city: "Bishkek",
      grade: "Grade 11",
      graduationYear: "2027",
      programStartDate: new Date().toISOString().slice(0, 10),
      targetCountries: payload.targetCountry ? [payload.targetCountry] : ["United States"],
      gpa: "3.80 / 4.0",
      gradingScale: "4.0 Scale",
      satScore: "—",
      ieltsScore: "—",
      toeflScore: "—",
      otherTests: [],
      schools: [],
      academicRecords: [],
      activitiesList: [],
      group: settings.groups[0]?.name || "Onboarding Cohort",
      progress: Number(payload.progress ?? 10),
      status: payload.status || "Active",
      joinedDate: new Date().toISOString().slice(0, 10),
      attentionReason: payload.curatorId ? "" : "No curator assigned",
      universities: [],
      documents: [],
      internalNotes: [],
      issues: [],
      ...payload,
      curatorId: payload.curatorId || null,
    };
    setRawStudents((prev) => [newStudent, ...prev]);
    logActivity(
      settings.adminName,
      `added student ${newStudent.name}`,
      "student",
      newStudent.id,
      newStudent.curatorId || "",
      "student",
    );
    showToast(`Student ${newStudent.name} added`);
  }

  function updateStudent(id, updates) {
    if (!requireStudentAccess(id)) return;
    const safeUpdates =
      authSession?.role === ROLES.CURATOR
        ? (({ curatorId: _c, status: _s, ...rest }) => rest)(updates)
        : updates;
    setRawStudents((prev) =>
      prev.map((student) => {
        if (student.id !== id) return student;
        const nextCurator =
          safeUpdates.curatorId !== undefined
            ? safeUpdates.curatorId
            : student.curatorId;
        return {
          ...student,
          ...safeUpdates,
          initials: safeUpdates.name
            ? getInitials(safeUpdates.name)
            : student.initials,
          attentionReason:
            safeUpdates.attentionReason !== undefined
              ? safeUpdates.attentionReason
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
    if (!requireAdmin("assign curator")) return;
    const student = rawStudents.find((s) => s.id === studentId);
    const curator = curators.find((c) => c.id === curatorId);

    setRawStudents((prev) =>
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
        curator.id,
        "student",
      );
      showToast(`Assigned ${curator.name} to ${student.name}`);
    } else if (student) {
      showToast(`Curator unassigned from ${student.name}`);
    }
  }

  function toggleStudentStatus(studentId) {
    if (!requireAdmin("archive student")) return;
    const target = rawStudents.find((s) => s.id === studentId);
    if (!target) return;
    const nextStatus = target.status === "Active" ? "Archived" : "Active";
    updateStudent(studentId, { status: nextStatus });
    logActivity(
      settings.adminName,
      `${nextStatus === "Archived" ? "archived" : "restored"} ${target.name}`,
      "student",
      studentId,
      target.curatorId || "",
      "student",
    );
  }

  function addStudentNote(
    studentId,
    text,
    authorName = settings.adminName,
    role = "Admin",
    adminOnly = false,
  ) {
    if (!requireStudentAccess(studentId)) return;
    if (!text.trim()) return;
    const isActuallyAdminOnly =
      Boolean(adminOnly) && authSession?.role !== ROLES.CURATOR;
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              internalNotes: [
                {
                  id: `note-${Date.now()}`,
                  author: authorName,
                  role,
                  adminOnly: isActuallyAdminOnly,
                  createdAt: new Date().toISOString().slice(0, 10),
                  text: text.trim(),
                },
                ...(s.internalNotes || []),
              ],
            }
          : s,
      ),
    );
    logActivity(
      authorName,
      "added an internal note",
      "student",
      studentId,
      authSession?.curatorId || "",
      "feedback",
    );
    showToast("Internal note saved");
  }

  function addStudentUniversity(studentId, university) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              universities: [
                {
                  id: `uni-${Date.now()}`,
                  intendedProgram: university.major || "",
                  applicationType: "Regular Decision",
                  ...university,
                },
                ...(s.universities || []),
              ],
            }
          : s,
      ),
    );
    showToast("University added to shortlist");
  }

  function updateStudentUniversity(studentId, uniId, updates) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              universities: (s.universities || []).map((u) =>
                u.id === uniId ? { ...u, ...updates } : u,
              ),
            }
          : s,
      ),
    );
    showToast("University updated");
  }

  function deleteStudentUniversity(studentId, uniId) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              universities: (s.universities || []).filter((u) => u.id !== uniId),
            }
          : s,
      ),
    );
    showToast("University removed");
  }

  function addStudentDocument(studentId, doc) {
    setRawStudents((prev) =>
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

  function updateStudentDocument(studentId, docId, updates) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              documents: (s.documents || []).map((d) =>
                d.id === docId ? { ...d, ...updates } : d,
              ),
            }
          : s,
      ),
    );
    showToast("Document status updated");
  }

  // Schools, Academic Records, Other Tests, Activities & Achievements
  function addStudentSchool(studentId, school) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? { ...s, schools: [{ id: `sch-${Date.now()}`, ...school }, ...(s.schools || [])] }
          : s,
      ),
    );
    showToast("School added");
  }

  function deleteStudentSchool(studentId, schoolId) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? { ...s, schools: (s.schools || []).filter((sc) => sc.id !== schoolId) }
          : s,
      ),
    );
    showToast("School removed");
  }

  function addStudentAcademicRecord(studentId, record) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              academicRecords: [
                { id: `rec-${Date.now()}`, status: "Pending", ...record },
                ...(s.academicRecords || []),
              ],
            }
          : s,
      ),
    );
    showToast("Academic record added");
  }

  function addStudentOtherTest(studentId, test) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              otherTests: [{ id: `tst-${Date.now()}`, ...test }, ...(s.otherTests || [])],
            }
          : s,
      ),
    );
    showToast("Test score added");
  }

  function deleteStudentOtherTest(studentId, testId) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? { ...s, otherTests: (s.otherTests || []).filter((t) => t.id !== testId) }
          : s,
      ),
    );
    showToast("Test score removed");
  }

  function addStudentActivityItem(studentId, item) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              activitiesList: [
                { id: `actv-${Date.now()}`, ...item },
                ...(s.activitiesList || []),
              ],
            }
          : s,
      ),
    );
    showToast("Activity / achievement added");
  }

  function updateStudentActivityItem(studentId, itemId, updates) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              activitiesList: (s.activitiesList || []).map((a) =>
                a.id === itemId ? { ...a, ...updates } : a,
              ),
            }
          : s,
      ),
    );
    showToast("Activity updated");
  }

  function deleteStudentActivityItem(studentId, itemId) {
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              activitiesList: (s.activitiesList || []).filter((a) => a.id !== itemId),
            }
          : s,
      ),
    );
    showToast("Activity removed");
  }

  // Student Issues (never deleted when resolved)
  function addStudentIssue(studentId, issue) {
    if (!requireStudentAccess(studentId)) return;
    const stu = rawStudents.find((s) => s.id === studentId);
    const newIssue = {
      id: `iss-${Date.now()}`,
      status: "Open",
      severity: "Medium",
      reportedBy: settings.adminName,
      createdAt: new Date().toISOString().slice(0, 10),
      resolvedAt: "",
      curatorComment: "",
      ...issue,
    };
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId ? { ...s, issues: [newIssue, ...(s.issues || [])] } : s,
      ),
    );
    logActivity(
      newIssue.reportedBy,
      `logged issue "${newIssue.title}" for ${stu?.name || "student"}`,
      "alert",
      studentId,
      stu?.curatorId || "",
      "issue",
    );
    showToast("Issue logged");
  }

  function updateStudentIssue(studentId, issueId, updates) {
    if (!requireStudentAccess(studentId)) return;
    setRawStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              issues: (s.issues || []).map((iss) =>
                iss.id === issueId
                  ? {
                      ...iss,
                      ...updates,
                      resolvedAt:
                        updates.status === "Resolved" || updates.status === "Closed"
                          ? iss.resolvedAt || new Date().toISOString().slice(0, 10)
                          : "",
                    }
                  : iss,
              ),
            }
          : s,
      ),
    );
    showToast("Issue updated");
  }

  // Curators CRUD
  function addCurator(payload) {
    if (!requireAdmin("create curator")) return;
    const newCurator = {
      id: `cur-${Date.now()}`,
      initials: getInitials(payload.name),
      photoUrl: "",
      phone: "+1 (555) 010-0000",
      bio: "WISE admissions mentor supporting international applicants.",
      capacity: Number(payload.capacity || 8),
      status: payload.status || "Active",
      joined: new Date().toISOString().slice(0, 10),
      rating: 4.8,
      language: "English",
      notificationPrefs: {
        newSubmissions: true,
        overdueAlerts: true,
        deadlineReminders: true,
        goalReviewRequests: true,
        digestFrequency: "Daily",
      },
      ...payload,
    };
    setCurators((prev) => [newCurator, ...prev]);
    logActivity(settings.adminName, `added curator ${newCurator.name}`, "system");
    showToast(`Curator ${newCurator.name} added`);
  }

  function updateCurator(id, updates) {
    if (authSession?.role === ROLES.CURATOR) {
      if (id !== authSession.curatorId) {
        showToast("Permission denied: cannot edit another curator", "warning");
        return;
      }
      const {
        status: _st,
        capacity: _cap,
        rating: _rat,
        joined: _j,
        ...allowedUpdates
      } = updates;
      setCurators((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                ...allowedUpdates,
                initials: allowedUpdates.name
                  ? getInitials(allowedUpdates.name)
                  : c.initials,
              }
            : c,
        ),
      );
      showToast("Profile updated");
      return;
    }
    if (!requireAdmin("update curator")) return;
    setCurators((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              ...updates,
              capacity:
                updates.capacity !== undefined ? Number(updates.capacity) : c.capacity,
              initials: updates.name ? getInitials(updates.name) : c.initials,
            }
          : c,
      ),
    );
    showToast("Curator profile updated");
  }

  function deleteCurator(id) {
    if (!requireAdmin("delete curator")) return;
    const target = curators.find((c) => c.id === id);
    if (!target) return;
    setCurators((prev) => prev.filter((c) => c.id !== id));
    setRawStudents((prev) =>
      prev.map((s) =>
        s.curatorId === id
          ? { ...s, curatorId: null, attentionReason: "No curator assigned" }
          : s,
      ),
    );
    logActivity(
      settings.adminName,
      `deleted curator account ${target.name}`,
      "system",
    );
    showToast(`Curator ${target.name} deleted`);
  }

  function assignStudentsToCurator(curatorId, studentIds) {
    if (!requireAdmin("assign students to curator")) return;
    const curator = curators.find((c) => c.id === curatorId);
    setRawStudents((prev) =>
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
        null,
        curatorId,
      );
      showToast(`Updated assigned students for ${curator.name}`);
    }
  }

  // Assignment Templates CRUD (editing templates NEVER mutates already assigned tasks)
  function addAssignmentTemplate(payload) {
    if (!requireAdmin("create assignment template")) return null;
    const tpl = {
      id: `tpl-${Date.now()}`,
      description: "",
      category: settings.assignmentCategories[0] || "Essay Writing",
      priority: "Medium",
      defaultDays: 7,
      archived: false,
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
      ...payload,
    };
    setAssignmentTemplates((prev) => [tpl, ...prev]);
    logActivity(settings.adminName, `created assignment template "${tpl.title}"`, "assignment");
    showToast("Assignment template created");
    return tpl;
  }

  function updateAssignmentTemplate(id, updates) {
    if (!requireAdmin("edit assignment template")) return;
    setAssignmentTemplates((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, ...updates, updatedAt: new Date().toISOString().slice(0, 10) }
          : t,
      ),
    );
    showToast("Template updated (existing assigned tasks unchanged)");
  }

  function duplicateAssignmentTemplate(id) {
    if (!requireAdmin("duplicate assignment template")) return;
    const src = assignmentTemplates.find((t) => t.id === id);
    if (!src) return;
    const copy = {
      ...src,
      id: `tpl-${Date.now()}`,
      title: `${src.title} (Copy)`,
      archived: false,
      createdAt: new Date().toISOString().slice(0, 10),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setAssignmentTemplates((prev) => [copy, ...prev]);
    showToast("Template copied");
  }

  function archiveAssignmentTemplate(id, archived = true) {
    if (!requireAdmin("archive assignment template")) return;
    setAssignmentTemplates((prev) =>
      prev.map((t) => (t.id === id ? { ...t, archived } : t)),
    );
    showToast(archived ? "Template archived" : "Template restored");
  }

  function addAssignmentCategory(name) {
    if (!requireAdmin("add assignment category")) return;
    const clean = name.trim();
    if (!clean) return;
    if (settings.assignmentCategories.includes(clean)) {
      showToast("Category already exists", "warning");
      return;
    }
    setSettings((prev) => ({
      ...prev,
      assignmentCategories: [...prev.assignmentCategories, clean],
    }));
    showToast(`Category "${clean}" added`);
  }

  // Assign independent instances per student
  function assignTaskToStudents({
    templateId = "",
    title,
    description,
    category,
    priority = "Medium",
    curatorId = "",
    goalId = "",
    studentConfigs = [], // [{ studentId, deadline, personalInstruction }]
    assignedBy = settings.adminName,
    targetLabel = "",
  }) {
    if (!studentConfigs.length) return;
    if (authSession?.role === ROLES.CURATOR) {
      const forbidden = studentConfigs.some(
        (c) => !requireStudentAccess(c.studentId),
      );
      if (forbidden) return;
    }
    const created = studentConfigs.map((cfg, idx) => {
      const stu = rawStudents.find((s) => s.id === cfg.studentId);
      const effectiveCurator = curatorId || stu?.curatorId || "";
      const dl = cfg.deadline || "2026-12-15";
      return {
        id: `asg-${Date.now()}-${idx}`,
        templateId,
        title,
        description,
        personalInstruction: cfg.personalInstruction || "",
        category,
        studentId: cfg.studentId,
        assignedStudentIds: [cfg.studentId],
        curatorId: effectiveCurator,
        goalId: goalId || "",
        priority,
        initialDeadline: dl,
        deadline: dl,
        status: "Assigned",
        submittedAt: "",
        actualSubmittedAt: "",
        rescheduleCount: 0,
        rescheduleHistory: [],
        revisionCount: 0,
        submissionText: "",
        submissionFile: "",
        feedback: "",
        submissions: [],
        reviews: [],
        archived: false,
      };
    });

    setAssignments((prev) => [...created, ...prev]);

    const goalTitle = goals.find((g) => g.id === goalId)?.title || "";
    const names = studentConfigs
      .map((c) => rawStudents.find((s) => s.id === c.studentId)?.name)
      .filter(Boolean);

    setAssignmentHistory((prev) => [
      {
        id: `ah-${Date.now()}`,
        templateId,
        templateTitle: title,
        assignedBy,
        assignedAt: "2026-12-01 22:45",
        targetLabel: targetLabel || names.join(", "),
        studentIds: studentConfigs.map((c) => c.studentId),
        deadlineSummary:
          studentConfigs.length === 1
            ? studentConfigs[0].deadline
            : `${studentConfigs.length} custom deadlines`,
        goalTitle,
      },
      ...prev,
    ]);

    created.forEach((asg) => {
      const stu = rawStudents.find((s) => s.id === asg.studentId);
      logActivity(
        assignedBy,
        `assigned "${title}" to ${stu?.name || "student"}`,
        "assignment",
        asg.studentId,
        asg.curatorId || "",
        "assignment",
      );
      emitNotification({
        title: `New Assignment: ${title}`,
        message: `${assignedBy} assigned "${title}" (Deadline: ${asg.deadline}).`,
        type: "New Assignment",
        targetRole: "Student",
        studentId: asg.studentId,
        curatorId: asg.curatorId || "",
        relatedType: "assignment",
        relatedId: asg.id,
        targetHref: "/student/assignments",
        adminHref: `/admin/students/${asg.studentId}`,
        recipientType: "Individual Student",
        recipientLabel: stu?.name || "Student",
      });
    });

    showToast(`Assigned to ${created.length} student${created.length > 1 ? "s" : ""}`);
  }

  // Legacy-friendly single assignment creation
  function addAssignment(payload) {
    const ids =
      payload.assignedStudentIds?.length > 0
        ? payload.assignedStudentIds
        : payload.studentId
          ? [payload.studentId]
          : [];
    if (ids.length > 0) {
      assignTaskToStudents({
        templateId: payload.templateId || "",
        title: payload.title,
        description: payload.description || "",
        category: payload.category,
        priority: payload.priority || "Medium",
        curatorId: payload.curatorId || "",
        goalId: payload.goalId || "",
        studentConfigs: ids.map((sid) => ({
          studentId: sid,
          deadline: payload.deadline || "2026-12-15",
          personalInstruction: payload.personalInstruction || "",
        })),
      });
      return;
    }
    addAssignmentTemplate({
      title: payload.title,
      description: payload.description || "",
      category: payload.category,
      priority: payload.priority || "Medium",
    });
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

  function startAssignment(id) {
    setAssignments((prev) =>
      prev.map((item) =>
        item.id === id && item.status === "Assigned"
          ? { ...item, status: "In Progress" }
          : item,
      ),
    );
    showToast("Assignment marked In Progress");
  }

  // Student submission (never overwrites previous attempts!)
  function submitAssignmentAttempt(
    assignmentId,
    { text = "", externalLink = "", attachments = [] },
    studentName = "Alex Morgan",
  ) {
    const target = assignments.find((a) => a.id === assignmentId);
    if (!target) return;

    const nowDate = "2026-12-01";
    const nowTime = "2026-12-01 22:45";
    const prevSubs = target.submissions || [];
    const attemptNumber = prevSubs.length + 1;
    const newAttempt = {
      id: `sub-${Date.now()}`,
      attemptNumber,
      submittedAt: nowTime,
      text: text.trim(),
      externalLink: externalLink.trim(),
      attachments: attachments.map((att, idx) => ({
        id: att.id || `att-${Date.now()}-${idx}`,
        name: att.name,
        size: att.size || "120 KB",
        type: att.type || "FILE",
      })),
    };

    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
              ...item,
              status: "Submitted",
              submittedAt: nowDate,
              actualSubmittedAt: nowDate,
              submissionText: newAttempt.text,
              submissionFile: newAttempt.attachments[0]?.name || item.submissionFile,
              submissions: [newAttempt, ...prevSubs],
            }
          : item,
      ),
    );

    const curator = curators.find((c) => c.id === target.curatorId);
    logActivity(
      studentName,
      `${attemptNumber > 1 ? "resubmitted" : "submitted"} "${target.title}" (Attempt #${attemptNumber})`,
      "assignment",
      target.studentId || target.assignedStudentIds?.[0] || "",
      target.curatorId || "",
      "assignment",
    );

    emitNotification({
      title: `${studentName} ${attemptNumber > 1 ? "resubmitted" : "submitted"} ${target.title}`,
      message: `Attempt #${attemptNumber} is ready for curator review.`,
      type: "New Feedback",
      targetRole: "Curator",
      studentId: target.studentId || target.assignedStudentIds?.[0] || "",
      curatorId: target.curatorId || "",
      relatedType: "assignment",
      relatedId: target.id,
      targetHref: `/profile/curator?id=${target.curatorId || "cur-1"}`,
      adminHref: `/admin/assignments`,
      recipientType: "Curator",
      recipientLabel: curator?.name || "Assigned Curator",
    });

    showToast(
      attemptNumber > 1
        ? `Resubmitted (Attempt #${attemptNumber})`
        : "Assignment submitted for review",
    );
  }

  // Curator / Admin Review (Approve / Request Revision / Under Review)
  function reviewAssignment(
    assignmentId,
    { decision, feedback = "", reviewerName = settings.adminName },
  ) {
    const target = assignments.find((a) => a.id === assignmentId);
    if (!target) return;
    const studentId = target.studentId || target.assignedStudentIds?.[0] || "";
    if (!requireStudentAccess(studentId)) return;
    const stu = rawStudents.find((s) => s.id === studentId);
    const reviewEntry = {
      id: `rev-${Date.now()}`,
      reviewerName,
      reviewedAt: "2026-12-01 22:45",
      decision,
      feedback: feedback.trim(),
    };

    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
              ...item,
              status: decision,
              feedback: feedback.trim() || item.feedback,
              revisionCount:
                decision === "Revision Required"
                  ? (item.revisionCount || 0) + 1
                  : item.revisionCount || 0,
              reviews: [reviewEntry, ...(item.reviews || [])],
            }
          : item,
      ),
    );

    logActivity(
      reviewerName,
      `${decision === "Approved" ? "approved" : decision === "Revision Required" ? "requested revision on" : "reviewed"} "${target.title}" for ${stu?.name || "student"}`,
      "review",
      studentId,
      target.curatorId || "",
      decision === "Revision Required" ? "feedback" : "review",
    );

    const notifType =
      decision === "Approved"
        ? "Submission Approved"
        : decision === "Revision Required"
          ? "Revision Required"
          : "New Feedback";

    emitNotification({
      title:
        decision === "Approved"
          ? `Approved: ${target.title}`
          : decision === "Revision Required"
            ? `Revision Required: ${target.title}`
            : `Review Update: ${target.title}`,
      message:
        feedback.trim() ||
        `${reviewerName} updated your submission status to ${decision}.`,
      type: notifType,
      targetRole: "Student",
      studentId,
      curatorId: target.curatorId || "",
      relatedType: "assignment",
      relatedId: target.id,
      targetHref: "/student/assignments",
      adminHref: `/admin/students/${studentId}`,
      recipientType: "Individual Student",
      recipientLabel: stu?.name || "Student",
    });

    showToast(`Submission marked ${decision}`);
  }

  function rescheduleAssignmentDeadline(
    assignmentId,
    newDate,
    reason,
    actorName = settings.adminName,
  ) {
    const target = assignments.find((a) => a.id === assignmentId);
    if (!target || !newDate) return;
    const studentId = target.studentId || target.assignedStudentIds?.[0] || "";
    if (!requireStudentAccess(studentId)) return;
    const stu = rawStudents.find((s) => s.id === studentId);
    const entry = {
      id: `rsh-${Date.now()}`,
      fromDate: target.deadline,
      toDate: newDate,
      reason: reason.trim() || "Deadline adjusted",
      rescheduledBy: actorName,
      at: "2026-12-01",
    };

    setAssignments((prev) =>
      prev.map((item) =>
        item.id === assignmentId
          ? {
              ...item,
              initialDeadline: item.initialDeadline || item.deadline,
              deadline: newDate,
              rescheduleCount: (item.rescheduleCount || 0) + 1,
              rescheduleHistory: [entry, ...(item.rescheduleHistory || [])],
            }
          : item,
      ),
    );

    logActivity(
      actorName,
      `rescheduled deadline for "${target.title}" (${target.deadline} → ${newDate})`,
      "deadline",
      studentId,
      target.curatorId || "",
      "deadline",
    );

    emitNotification({
      title: `Deadline Changed: ${target.title}`,
      message: `New deadline is ${newDate} (was ${target.deadline}). Reason: ${entry.reason}`,
      type: "Deadline Changed",
      targetRole: "Student",
      studentId,
      curatorId: target.curatorId || "",
      relatedType: "assignment",
      relatedId: target.id,
      targetHref: "/student/assignments",
      adminHref: `/admin/students/${studentId}`,
      recipientType: "Individual Student",
      recipientLabel: stu?.name || "Student",
    });

    showToast("Deadline rescheduled");
  }

  // Goals CRUD + Weighted Completion & Confirmation
  function addGoal(payload, actorName = settings.adminName) {
    if (!requireStudentAccess(payload.studentId)) return;
    const progress = Number(payload.progress ?? 0);
    const stu = rawStudents.find((s) => s.id === payload.studentId);
    const newGoal = {
      id: `goal-${Date.now()}`,
      description: "",
      stage: "Discovery",
      priority: "Medium",
      weight: Number(payload.weight ?? 20),
      completionCriteria: "",
      curatorId: stu?.curatorId || "",
      confirmedBy: "",
      confirmedAt: "",
      milestones: [],
      relatedAssignmentIds: [],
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
      actorName,
      `added goal "${newGoal.title}" (${newGoal.weight}% weight)`,
      "goal",
      newGoal.studentId,
      newGoal.curatorId,
      "goal",
    );
    if (stu) {
      emitNotification({
        title: `New Goal Added: ${newGoal.title}`,
        message: `${actorName} added a goal (${newGoal.weight}% weight) to your individual admission plan.`,
        type: "New Goal",
        targetRole: "Student",
        studentId: stu.id,
        curatorId: newGoal.curatorId,
        relatedType: "goal",
        relatedId: newGoal.id,
        targetHref: "/student/profile?tab=goals",
        adminHref: `/admin/students/${stu.id}`,
        recipientType: "Individual Student",
        recipientLabel: stu.name,
      });
    }
    showToast("Goal added");
  }

  function updateGoal(id, updates, actorName = settings.adminName) {
    const target = goals.find((g) => g.id === id);
    if (target && !requireStudentAccess(target.studentId)) return;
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
        return {
          ...g,
          ...updates,
          weight: updates.weight !== undefined ? Number(updates.weight) : g.weight,
          progress: status === "Completed" ? 100 : progress,
          status,
        };
      }),
    );
    if (target) {
      logActivity(
        actorName,
        `updated goal "${updates.title || target.title}"`,
        "goal",
        target.studentId,
        target.curatorId || "",
        "goal",
      );
    }
    showToast("Goal updated");
  }

  function toggleGoalMilestone(goalId, milestoneId) {
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== goalId) return g;
        const nextMilestones = (g.milestones || []).map((m) =>
          m.id === milestoneId ? { ...m, completed: !m.completed } : m,
        );
        const doneCount = nextMilestones.filter((m) => m.completed).length;
        const nextProgress =
          nextMilestones.length > 0
            ? Math.round((doneCount / nextMilestones.length) * 100)
            : g.progress;
        return {
          ...g,
          milestones: nextMilestones,
          progress: g.status === "Completed" ? 100 : nextProgress,
        };
      }),
    );
    showToast("Milestone updated");
  }

  function confirmGoalCompletion(goalId, confimerName = settings.adminName) {
    const target = goals.find((g) => g.id === goalId);
    if (!target) return;
    if (!requireStudentAccess(target.studentId)) return;
    const stu = rawStudents.find((s) => s.id === target.studentId);
    setGoals((prev) =>
      prev.map((g) =>
        g.id === goalId
          ? {
              ...g,
              status: "Completed",
              progress: 100,
              confirmedBy: confimerName,
              confirmedAt: "2026-12-01",
            }
          : g,
      ),
    );
    logActivity(
      confimerName,
      `confirmed completion of goal "${target.title}" (${target.weight}% weight)`,
      "goal",
      target.studentId,
      target.curatorId || "",
      "goal",
    );
    if (stu) {
      emitNotification({
        title: `Goal Confirmed: ${target.title}`,
        message: `${confimerName} confirmed completion of your goal (${target.weight}% weight added to overall progress).`,
        type: "New Plan Version",
        targetRole: "Student",
        studentId: stu.id,
        curatorId: target.curatorId || "",
        relatedType: "goal",
        relatedId: target.id,
        targetHref: "/student/profile?tab=goals",
        adminHref: `/admin/students/${stu.id}`,
        recipientType: "Individual Student",
        recipientLabel: stu.name,
      });
    }
    showToast("Goal completion confirmed");
  }

  function requestGoalReview(goalId, studentName = "Alex Morgan") {
    const target = goals.find((g) => g.id === goalId);
    if (!target) return;
    setGoals((prev) =>
      prev.map((g) =>
        g.id === goalId ? { ...g, status: "Ready for Review" } : g,
      ),
    );
    emitNotification({
      title: `${studentName} requested goal sign-off`,
      message: `Goal "${target.title}" is marked Ready for Review.`,
      type: "New Goal",
      targetRole: "Curator",
      studentId: target.studentId,
      curatorId: target.curatorId || "cur-1",
      relatedType: "goal",
      relatedId: target.id,
      targetHref: `/admin/students/${target.studentId}`,
      adminHref: `/admin/students/${target.studentId}`,
      recipientType: "Curator",
      recipientLabel:
        curators.find((c) => c.id === target.curatorId)?.name || "Curator",
    });
    showToast("Sent to curator for goal confirmation");
  }

  // Resources CRUD
  function addResource(payload) {
    if (!requireAdmin("create resource")) return;
    setResources((prev) => [
      {
        id: `res-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        visibility: payload.visibility || "Published",
        archived: false,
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
    if (!requireAdmin("update resource")) return;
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

  function archiveResource(id, archived = true) {
    if (!requireAdmin("archive resource")) return;
    setResources((prev) =>
      prev.map((item) => (item.id === id ? { ...item, archived } : item)),
    );
    showToast(archived ? "Resource archived" : "Resource restored");
  }

  function deleteResource(id) {
    if (!requireAdmin("delete resource")) return;
    setResources((prev) => prev.filter((item) => item.id !== id));
    showToast("Resource deleted");
  }

  function addResourceCategory(name) {
    if (!requireAdmin("add resource category")) return;
    const clean = name.trim();
    if (!clean) return;
    if (settings.resourceCategories.includes(clean)) {
      showToast("Category already exists", "warning");
      return;
    }
    setSettings((prev) => ({
      ...prev,
      resourceCategories: [...prev.resourceCategories, clean],
    }));
    showToast(`Resource category "${clean}" added`);
  }

  // Deadlines CRUD
  function addDeadline(payload) {
    if (!requireStudentAccess(payload.studentId)) return;
    setDeadlines((prev) => [
      {
        id: `dl-${Date.now()}`,
        initialDate: payload.date,
        actualSubmittedAt: "",
        rescheduleCount: 0,
        rescheduleReason: "",
        rescheduleHistory: [],
        historicalOverdue: false,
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
      "deadline",
      payload.studentId,
      "",
      "deadline",
    );
    showToast("Deadline scheduled");
  }

  function updateDeadline(id, updates) {
    setDeadlines((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...updates } : d)),
    );
    showToast("Deadline updated");
  }

  function rescheduleDeadline(id, newDate, reason, actorName = settings.adminName) {
    const target = deadlines.find((d) => d.id === id);
    if (!target || !newDate) return;
    if (!requireStudentAccess(target.studentId)) return;
    const stu = rawStudents.find((s) => s.id === target.studentId);
    const entry = {
      id: `dr-${Date.now()}`,
      fromDate: target.date,
      toDate: newDate,
      reason: reason.trim() || "Adjusted schedule",
      by: actorName,
      at: "2026-12-01",
    };
    setDeadlines((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              initialDate: d.initialDate || d.date,
              date: newDate,
              rescheduleCount: (d.rescheduleCount || 0) + 1,
              rescheduleReason: entry.reason,
              rescheduleHistory: [entry, ...(d.rescheduleHistory || [])],
            }
          : d,
      ),
    );
    logActivity(
      actorName,
      `rescheduled deadline "${target.title}" to ${newDate} (${entry.reason})`,
      "deadline",
      target.studentId,
      stu?.curatorId || "",
      "deadline",
    );
    if (stu) {
      emitNotification({
        title: `Deadline Changed: ${target.title}`,
        message: `Updated from ${target.date} to ${newDate}. Reason: ${entry.reason}`,
        type: "Deadline Changed",
        targetRole: "Student",
        studentId: stu.id,
        curatorId: stu.curatorId || "",
        relatedType: "deadline",
        relatedId: target.id,
        targetHref: "/student/profile?tab=deadlines",
        adminHref: `/admin/students/${stu.id}`,
        recipientType: "Individual Student",
        recipientLabel: stu.name,
      });
    }
    showToast("Deadline rescheduled");
  }

  function toggleDeadlineComplete(id) {
    const target = deadlines.find((d) => d.id === id);
    if (target && !requireStudentAccess(target.studentId)) return;
    setDeadlines((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const nextCompleted = !d.completed;
        const wasLate = computeDaysLate(d.date, nextCompleted ? "2026-12-01" : "") > 0;
        return {
          ...d,
          completed: nextCompleted,
          actualSubmittedAt: nextCompleted ? d.actualSubmittedAt || "2026-12-01" : "",
          historicalOverdue: d.historicalOverdue || wasLate,
        };
      }),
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

  function markAllNotificationsRead(filterFn = null) {
    setNotifications((prev) =>
      prev.map((n) => {
        if (filterFn && !filterFn(n)) return n;
        return {
          ...n,
          read: true,
          readCount: n.totalRecipients,
          status: "Read",
        };
      }),
    );
    showToast("Notifications marked as read");
  }

  function deleteNotification(id) {
    if (!requireAdmin("delete notification")) return;
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    showToast("Notification deleted");
  }

  function sendNotification(payload) {
    if (!requireAdmin("send broadcast notification")) return;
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

    const matchedStudent =
      payload.recipientType === "Individual Student"
        ? students.find((s) => s.name === payload.recipientLabel)
        : null;

    const newNotif = {
      id: `notif-${Date.now()}`,
      sentAt: "2026-12-01 22:45",
      totalRecipients,
      readCount: 0,
      status: "Unread",
      read: false,
      targetRole:
        payload.recipientType === "All Curators"
          ? "Curator"
          : payload.recipientType === "All Students"
            ? "All"
            : "Student",
      studentId: matchedStudent?.id || "",
      curatorId: "",
      relatedType: payload.relatedType || "student",
      relatedId: matchedStudent?.id || "",
      targetHref: matchedStudent
        ? "/student/messages"
        : "/student/messages",
      adminHref: matchedStudent
        ? `/admin/students/${matchedStudent.id}`
        : "/admin/notifications",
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
    if (!requireAdmin("update global settings")) return;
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
    assignmentTemplates,
    assignments,
    assignmentHistory,
    goals,
    resources,
    deadlines,
    notifications,
    activities,
    settings,
    metrics,
    toast,
    showToast,
    authSession,
    authReady,
    currentCurator,
    loginWithRole,
    loginWithEmail,
    ensureWorkspaceSession,
    logout,
    addStudent,
    updateStudent,
    assignCuratorToStudent,
    toggleStudentStatus,
    addStudentNote,
    addStudentUniversity,
    updateStudentUniversity,
    deleteStudentUniversity,
    addStudentDocument,
    updateStudentDocument,
    addStudentSchool,
    deleteStudentSchool,
    addStudentAcademicRecord,
    addStudentOtherTest,
    deleteStudentOtherTest,
    addStudentActivityItem,
    updateStudentActivityItem,
    deleteStudentActivityItem,
    addStudentIssue,
    updateStudentIssue,
    addCurator,
    updateCurator,
    deleteCurator,
    assignStudentsToCurator,
    addAssignmentTemplate,
    updateAssignmentTemplate,
    duplicateAssignmentTemplate,
    archiveAssignmentTemplate,
    addAssignmentCategory,
    assignTaskToStudents,
    addAssignment,
    updateAssignment,
    archiveAssignment,
    startAssignment,
    submitAssignmentAttempt,
    reviewAssignment,
    rescheduleAssignmentDeadline,
    addGoal,
    updateGoal,
    toggleGoalMilestone,
    confirmGoalCompletion,
    requestGoalReview,
    addResource,
    updateResource,
    archiveResource,
    deleteResource,
    addResourceCategory,
    addDeadline,
    updateDeadline,
    rescheduleDeadline,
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
