export const ROLES = {
  ADMIN: "ADMIN",
  CURATOR: "CURATOR",
  MENTOR: "MENTOR",
  STUDENT: "STUDENT",
};

export const CURATOR_ASSIGNMENT_ROLES = {
  PRIMARY: "PRIMARY",
  SECONDARY: "SECONDARY",
};

export const PERMISSIONS = {
  ACCESS_ADMIN_PANEL: "ACCESS_ADMIN_PANEL",
  MANAGE_CURATORS: "MANAGE_CURATORS",
  MANAGE_MENTORS: "MANAGE_MENTORS",
  ASSIGN_CURATORS: "ASSIGN_CURATORS",
  ASSIGN_MENTORS: "ASSIGN_MENTORS",
  MANAGE_ALL_STUDENTS: "MANAGE_ALL_STUDENTS",
  MANAGE_GLOBAL_SETTINGS: "MANAGE_GLOBAL_SETTINGS",
  MANAGE_ASSIGNMENT_LIBRARY: "MANAGE_ASSIGNMENT_LIBRARY",
  MANAGE_RESOURCES_LIBRARY: "MANAGE_RESOURCES_LIBRARY",
  VIEW_REPORTS: "VIEW_REPORTS",
  VIEW_ALL_CURATORS: "VIEW_ALL_CURATORS",
  VIEW_ALL_MENTORS: "VIEW_ALL_MENTORS",
  SEND_GLOBAL_NOTIFICATIONS: "SEND_GLOBAL_NOTIFICATIONS",
  MANAGE_ASSIGNED_STUDENTS: "MANAGE_ASSIGNED_STUDENTS",
  EDIT_OWN_CURATOR_PROFILE: "EDIT_OWN_CURATOR_PROFILE",
  EDIT_OWN_MENTOR_PROFILE: "EDIT_OWN_MENTOR_PROFILE",
};

const ROLE_PERMISSIONS = {
  [ROLES.ADMIN]: new Set([
    PERMISSIONS.ACCESS_ADMIN_PANEL,
    PERMISSIONS.MANAGE_CURATORS,
    PERMISSIONS.MANAGE_MENTORS,
    PERMISSIONS.ASSIGN_CURATORS,
    PERMISSIONS.ASSIGN_MENTORS,
    PERMISSIONS.MANAGE_ALL_STUDENTS,
    PERMISSIONS.MANAGE_GLOBAL_SETTINGS,
    PERMISSIONS.MANAGE_ASSIGNMENT_LIBRARY,
    PERMISSIONS.MANAGE_RESOURCES_LIBRARY,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.VIEW_ALL_CURATORS,
    PERMISSIONS.VIEW_ALL_MENTORS,
    PERMISSIONS.SEND_GLOBAL_NOTIFICATIONS,
    PERMISSIONS.MANAGE_ASSIGNED_STUDENTS,
  ]),
  [ROLES.CURATOR]: new Set([
    PERMISSIONS.MANAGE_ASSIGNED_STUDENTS,
    PERMISSIONS.EDIT_OWN_CURATOR_PROFILE,
  ]),
  [ROLES.MENTOR]: new Set([
    PERMISSIONS.MANAGE_ASSIGNED_STUDENTS,
    PERMISSIONS.EDIT_OWN_MENTOR_PROFILE,
  ]),
  [ROLES.STUDENT]: new Set([]),
};

export function normalizeRole(role) {
  if (!role || typeof role !== "string") return null;
  const upper = role.trim().toUpperCase();
  if (upper === ROLES.ADMIN) return ROLES.ADMIN;
  if (upper === ROLES.CURATOR) return ROLES.CURATOR;
  if (upper === ROLES.MENTOR) return ROLES.MENTOR;
  if (upper === ROLES.STUDENT) return ROLES.STUDENT;
  return null;
}

function getCuratorIdFromActor(actor) {
  return (
    actor?.curatorProfile?.id ||
    actor?.curatorProfileId ||
    actor?.curatorId ||
    null
  );
}

function getMentorIdFromActor(actor) {
  return (
    actor?.mentorProfile?.id ||
    actor?.mentorProfileId ||
    actor?.mentorId ||
    null
  );
}

function getStudentIdFromActor(actor) {
  return (
    actor?.studentProfile?.id ||
    actor?.studentProfileId ||
    actor?.studentId ||
    null
  );
}

export function hasPermission(session, permission) {
  const role = normalizeRole(session?.role);
  if (!role) return false;
  const set = ROLE_PERMISSIONS[role];
  return Boolean(set && set.has(permission));
}

export function getHomeDashboardForRole(role) {
  const normalized = normalizeRole(role);
  if (normalized === ROLES.ADMIN) return "/admin/dashboard";
  if (normalized === ROLES.CURATOR) return "/curator/dashboard";
  if (normalized === ROLES.MENTOR) return "/mentor/dashboard";
  if (normalized === ROLES.STUDENT) return "/student/dashboard";
  return "/login";
}

export function isAssignedMentor(session, student) {
  if (!session || !student) return false;
  if (normalizeRole(session.role) !== ROLES.MENTOR) return false;
  const mentorId = getMentorIdFromActor(session);
  if (!mentorId) return false;
  if (Array.isArray(student.mentorAssignments)) {
    return student.mentorAssignments.some(
      (a) => a.isActive !== false && a.mentorId === mentorId,
    );
  }
  if (student.mentorId && student.mentorId === mentorId) {
    return true;
  }
  return false;
}

/**
 * Returns the curator's active assignment role ('PRIMARY' | 'SECONDARY' | null)
 * for a given student record. Supports both backend relational curatorAssignments[]
 * and legacy single curatorId objects during staged migration.
 */
export function getCuratorAssignmentRole(session, student) {
  if (!session || !student) return null;
  if (normalizeRole(session.role) !== ROLES.CURATOR) return null;

  const curatorId = getCuratorIdFromActor(session);
  if (!curatorId) return null;

  if (Array.isArray(student.curatorAssignments)) {
    const match = student.curatorAssignments.find(
      (a) => a.isActive !== false && a.curatorId === curatorId,
    );
    return match?.assignmentRole || null;
  }

  if (student.curatorId && student.curatorId === curatorId) {
    return CURATOR_ASSIGNMENT_ROLES.PRIMARY;
  }

  return null;
}

export function canAccessStudent(session, student) {
  if (!session || !student) return false;
  const role = normalizeRole(session.role);
  if (role === ROLES.ADMIN) return true;
  if (role === ROLES.CURATOR) {
    return getCuratorAssignmentRole(session, student) !== null;
  }
  if (role === ROLES.MENTOR) {
    return isAssignedMentor(session, student);
  }
  if (role === ROLES.STUDENT) {
    const studentId = getStudentIdFromActor(session);
    return Boolean(studentId && student.id === studentId);
  }
  return false;
}

/**
 * Preserves PRIMARY vs SECONDARY curator write permissions and MENTOR write permissions:
 * - ADMIN: full write access
 * - PRIMARY CURATOR: write access to actively assigned student
 * - SECONDARY CURATOR: strictly read-only (returns false)
 * - MENTOR: write access to actively assigned student
 * - STUDENT: returns true only when allowStudentSelf is true and student owns record
 */
export function canModifyStudent(session, student, { allowStudentSelf = false } = {}) {
  if (!session || !student) return false;
  const role = normalizeRole(session.role);
  if (role === ROLES.ADMIN) return true;
  if (role === ROLES.CURATOR) {
    return (
      getCuratorAssignmentRole(session, student) ===
      CURATOR_ASSIGNMENT_ROLES.PRIMARY
    );
  }
  if (role === ROLES.MENTOR) {
    return isAssignedMentor(session, student);
  }
  if (role === ROLES.STUDENT) {
    const studentId = getStudentIdFromActor(session);
    return Boolean(allowStudentSelf && studentId && student.id === studentId);
  }
  return false;
}

export function getVisibleStudents(session, students = []) {
  if (!session) return [];
  const role = normalizeRole(session.role);
  if (role === ROLES.ADMIN) return students;
  if (role === ROLES.CURATOR || role === ROLES.MENTOR) {
    return students.filter((s) => canAccessStudent(session, s));
  }
  if (role === ROLES.STUDENT) {
    const studentId = getStudentIdFromActor(session);
    return students.filter((s) => s.id === studentId);
  }
  return [];
}

export function getVisibleInternalNotes(session, student) {
  if (!canAccessStudent(session, student)) return [];
  const role = normalizeRole(session.role);
  const notes = student?.internalNotes || student?.curatorNotes || [];
  if (role === ROLES.ADMIN) return notes;
  if (role === ROLES.CURATOR || role === ROLES.MENTOR) {
    return notes.filter((n) => !n.adminOnly);
  }
  return [];
}
