export const ROLES = {
  ADMIN: "admin",
  CURATOR: "curator",
  STUDENT: "student",
};

export const PERMISSIONS = {
  ACCESS_ADMIN_PANEL: "ACCESS_ADMIN_PANEL",
  MANAGE_CURATORS: "MANAGE_CURATORS",
  ASSIGN_CURATORS: "ASSIGN_CURATORS",
  MANAGE_ALL_STUDENTS: "MANAGE_ALL_STUDENTS",
  MANAGE_GLOBAL_SETTINGS: "MANAGE_GLOBAL_SETTINGS",
  MANAGE_ASSIGNMENT_LIBRARY: "MANAGE_ASSIGNMENT_LIBRARY",
  MANAGE_RESOURCES_LIBRARY: "MANAGE_RESOURCES_LIBRARY",
  VIEW_REPORTS: "VIEW_REPORTS",
  VIEW_ALL_CURATORS: "VIEW_ALL_CURATORS",
  SEND_GLOBAL_NOTIFICATIONS: "SEND_GLOBAL_NOTIFICATIONS",
  MANAGE_ASSIGNED_STUDENTS: "MANAGE_ASSIGNED_STUDENTS",
  EDIT_OWN_CURATOR_PROFILE: "EDIT_OWN_CURATOR_PROFILE",
};

const ROLE_PERMISSIONS = {
  [ROLES.ADMIN]: new Set([
    PERMISSIONS.ACCESS_ADMIN_PANEL,
    PERMISSIONS.MANAGE_CURATORS,
    PERMISSIONS.ASSIGN_CURATORS,
    PERMISSIONS.MANAGE_ALL_STUDENTS,
    PERMISSIONS.MANAGE_GLOBAL_SETTINGS,
    PERMISSIONS.MANAGE_ASSIGNMENT_LIBRARY,
    PERMISSIONS.MANAGE_RESOURCES_LIBRARY,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.VIEW_ALL_CURATORS,
    PERMISSIONS.SEND_GLOBAL_NOTIFICATIONS,
    PERMISSIONS.MANAGE_ASSIGNED_STUDENTS,
  ]),
  [ROLES.CURATOR]: new Set([
    PERMISSIONS.MANAGE_ASSIGNED_STUDENTS,
    PERMISSIONS.EDIT_OWN_CURATOR_PROFILE,
  ]),
  [ROLES.STUDENT]: new Set([]),
};

export function hasPermission(session, permission) {
  if (!session?.role) return false;
  const set = ROLE_PERMISSIONS[session.role];
  return Boolean(set && set.has(permission));
}

export function getHomeDashboardForRole(role) {
  if (role === ROLES.ADMIN) return "/admin/dashboard";
  if (role === ROLES.CURATOR) return "/curator/dashboard";
  if (role === ROLES.STUDENT) return "/student/dashboard";
  return "/login";
}

export function canAccessStudent(session, student) {
  if (!session || !student) return false;
  if (session.role === ROLES.ADMIN) return true;
  if (session.role === ROLES.CURATOR) {
    return Boolean(session.curatorId && student.curatorId === session.curatorId);
  }
  if (session.role === ROLES.STUDENT) {
    return student.id === session.studentId;
  }
  return false;
}

export function getVisibleStudents(session, students = []) {
  if (!session) return [];
  if (session.role === ROLES.ADMIN) return students;
  if (session.role === ROLES.CURATOR) {
    return students.filter((s) => s.curatorId === session.curatorId);
  }
  if (session.role === ROLES.STUDENT) {
    return students.filter((s) => s.id === session.studentId);
  }
  return [];
}

export function getVisibleInternalNotes(session, student) {
  if (!canAccessStudent(session, student)) return [];
  const notes = student?.internalNotes || [];
  if (session.role === ROLES.ADMIN) return notes;
  if (session.role === ROLES.CURATOR) {
    return notes.filter((n) => !n.adminOnly);
  }
  return [];
}
