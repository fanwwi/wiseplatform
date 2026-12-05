const STUDENT_STATUS_TO_UI = {
  ACTIVE: "Active",
  ARCHIVED: "Archived",
};

const CURATOR_STATUS_TO_UI = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  INACTIVE: "Inactive",
};

const GOAL_STAGE_TO_UI = {
  DISCOVERY: "Discovery",
  PROFILE_BUILDING: "Profile Building",
  TESTING: "Testing",
  SHORTLISTING: "Shortlisting",
  ESSAYS_DOCS: "Essays & Docs",
  SUBMISSION: "Submission",
};

const GOAL_STATUS_TO_UI = {
  NOT_STARTED: "Not Started",
  IN_PROGRESS: "In Progress",
  READY_FOR_REVIEW: "Ready for Review",
  COMPLETED: "Completed",
  ON_HOLD: "On Hold",
};

const PRIORITY_TO_UI = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  CRITICAL: "Critical",
};

const ASSIGNMENT_STATUS_TO_UI = {
  NOT_STARTED: "Not Started",
  IN_PROGRESS: "In Progress",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under Review",
  REVISION_REQUIRED: "Revision Required",
  APPROVED: "Approved",
  COMPLETED: "Completed",
  OVERDUE: "Overdue",
};

const APPLICATION_STATUS_TO_UI = {
  RESEARCHING: "Researching",
  SHORTLISTED: "Shortlisted",
  APPLYING: "Applying",
  SUBMITTED: "Submitted",
  ACCEPTED: "Accepted",
  WAITLISTED: "Waitlisted",
  REJECTED: "Rejected",
};

const APPLICATION_TYPE_TO_UI = {
  EARLY_ACTION: "Early Action",
  EARLY_DECISION: "Early Decision",
  REGULAR_DECISION: "Regular Decision",
  UCAS: "UCAS",
  ROLLING: "Rolling",
};

const ISSUE_STATUS_TO_UI = {
  OPEN: "Open",
  IN_PROGRESS: "In Progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

const ISSUE_CATEGORY_TO_UI = {
  MISSED_MEETING: "Missed Meeting",
  BROKEN_AGREEMENT: "Broken Agreement",
  REPEATED_RESUBMISSION: "Repeated Resubmission",
  OVERDUE_ESCALATION: "Overdue Escalation",
  OTHER: "Other Issue",
};

const DOCUMENT_STATUS_TO_UI = {
  PENDING: "Pending",
  UNDER_REVIEW: "Under Review",
  VERIFIED: "Verified",
  APPROVED: "Approved",
  REVISION_REQUIRED: "Revision Required",
  REJECTED: "Rejected",
};

const INVITATION_STATUS_TO_UI = {
  PENDING: "Pending",
  ACCEPTED: "Accepted",
  REVOKED: "Revoked",
  EXPIRED: "Expired",
};

export function formatIsoDate(value) {
  if (!value) return "";
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

export function deriveInitials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "WS";
  return parts
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function mapStudentStatusToUi(status) {
  return STUDENT_STATUS_TO_UI[status] || status || "Active";
}

export function mapUiStatusToStudentEnum(status) {
  if (!status || status === "All") return undefined;
  if (status === "Active" || status === "ACTIVE") return "ACTIVE";
  if (status === "Archived" || status === "ARCHIVED") return "ARCHIVED";
  return undefined;
}

export function mapCuratorStatusToUi(status) {
  return CURATOR_STATUS_TO_UI[status] || status || "Active";
}

export function mapUiStatusToCuratorEnum(status) {
  if (!status || status === "All") return undefined;
  if (status === "Active" || status === "ACTIVE") return "ACTIVE";
  if (status === "On Leave" || status === "ON_LEAVE") return "ON_LEAVE";
  if (status === "Inactive" || status === "INACTIVE") return "INACTIVE";
  return undefined;
}

export function mapInvitationStatusToUi(status) {
  return INVITATION_STATUS_TO_UI[status] || status || "Pending";
}

export function mapInvitation(raw) {
  if (!raw) return null;
  const provider = raw.mailDelivery?.provider || null;
  const isSmtpDelivered = provider === "smtp" && Boolean(raw.mailDelivery?.accepted);
  return {
    id: raw.id,
    studentId: raw.studentId,
    email: raw.email,
    rawStatus: raw.status,
    status: mapInvitationStatusToUi(raw.status),
    expiresAt: raw.expiresAt || null,
    sentAt: raw.sentAt || null,
    acceptedAt: raw.acceptedAt || null,
    revokedAt: raw.revokedAt || null,
    revokedReason: raw.revokedReason || null,
    createdAt: raw.createdAt || null,
    invitedBy: raw.invitedBy || null,
    mailDelivery: raw.mailDelivery
      ? {
          provider,
          messageId: raw.mailDelivery.messageId || null,
          accepted: Boolean(raw.mailDelivery.accepted),
          isRealEmailDelivered: isSmtpDelivered,
        }
      : null,
  };
}

export function mapCuratorAssignment(raw) {
  if (!raw) return null;
  const curatorUser = raw.curator?.user || {};
  return {
    id: raw.id,
    curatorId: raw.curatorId,
    studentId: raw.studentId,
    assignmentRole: raw.assignmentRole,
    isActive: raw.isActive !== false,
    assignedAt: raw.assignedAt || null,
    unassignedAt: raw.unassignedAt || null,
    unassignReason: raw.unassignReason || null,
    assignedBy: raw.assignedBy || null,
    curatorName: curatorUser.fullName || raw.curator?.fullName || "Curator",
    curatorEmail: curatorUser.email || raw.curator?.email || "",
  };
}

export function mapStudentListItem(raw) {
  if (!raw) return null;
  const user = raw.user || {};
  const academic = raw.academicProfile || {};
  const activeAssignments = Array.isArray(raw.curatorAssignments)
    ? raw.curatorAssignments
        .filter((a) => a.isActive !== false)
        .map(mapCuratorAssignment)
    : [];

  const primaryAssignment =
    activeAssignments.find((a) => a.assignmentRole === "PRIMARY") || null;
  const secondaryAssignments = activeAssignments.filter(
    (a) => a.assignmentRole === "SECONDARY",
  );

  const primaryGroupMembership = Array.isArray(raw.groupMemberships)
    ? raw.groupMemberships.find((m) => m.isPrimary && !m.leftAt) ||
      raw.groupMemberships[0]
    : null;

  const progress =
    typeof raw.weightedProgressPercent === "number"
      ? raw.weightedProgressPercent
      : typeof raw.cachedProgressPercent === "number"
        ? raw.cachedProgressPercent
        : 0;

  const fullName = user.fullName || raw.fullName || "Unnamed Student";

  return {
    id: raw.id,
    userId: raw.userId || user.id || null,
    name: fullName,
    fullName,
    initials: user.initials || deriveInitials(fullName),
    email: user.email || raw.email || "",
    phone: user.phone || "",
    photoUrl: user.photoUrl || null,
    locale: user.locale || "EN",
    timezone: user.timezone || "UTC",
    accountActivated: Boolean(user.isActive),
    lastLoginAt: user.lastLoginAt || null,
    rawStatus: raw.status || "ACTIVE",
    status: mapStudentStatusToUi(raw.status),
    isArchived: Boolean(raw.archivedAt) || raw.status === "ARCHIVED",
    archivedAt: raw.archivedAt || null,
    country: raw.country || "",
    city: raw.city || "",
    targetCountry:
      raw.targetCountry ||
      (Array.isArray(raw.targetCountries) && raw.targetCountries[0]) ||
      "",
    targetCountries: Array.isArray(raw.targetCountries)
      ? raw.targetCountries
      : raw.targetCountry
        ? [raw.targetCountry]
        : [],
    major: raw.major || "",
    grade: raw.grade || "",
    graduationYear: raw.graduationYear ?? null,
    programStartDate: formatIsoDate(raw.programStartDate),
    joinedAt: formatIsoDate(raw.joinedAt || raw.createdAt),
    cycle: raw.admissionCycle?.name || "",
    admissionCycleId: raw.admissionCycleId || raw.admissionCycle?.id || null,
    group: primaryGroupMembership?.group?.name || "",
    groupId:
      primaryGroupMembership?.groupId || primaryGroupMembership?.group?.id || null,
    curatorId: primaryAssignment?.curatorId || null,
    primaryCurator: primaryAssignment,
    secondaryCurators: secondaryAssignments,
    curatorAssignments: activeAssignments,
    progress,
    attentionReason: raw.attentionReason || "",
    gpa: academic.gpa || "",
    gradingScale: academic.gradingScale || "",
    satScore: academic.satScore || "",
    ieltsScore: academic.ieltsScore || "",
    toeflScore: academic.toeflScore || "",
  };
}

export function mapStudentDetail(raw) {
  if (!raw) return null;
  const base = mapStudentListItem(raw);

  const goals = Array.isArray(raw.goals)
    ? raw.goals.map((g) => ({
        id: g.id,
        studentId: g.studentId || raw.id,
        title: g.title,
        description: g.description || "",
        stage: GOAL_STAGE_TO_UI[g.stage] || g.stage || "Discovery",
        rawStage: g.stage,
        priority: PRIORITY_TO_UI[g.priority] || g.priority || "Medium",
        weight: g.weight ?? 20,
        targetDate: formatIsoDate(g.targetDate),
        progress: g.progressPercent ?? 0,
        status: GOAL_STATUS_TO_UI[g.status] || g.status || "Not Started",
        rawStatus: g.status,
        completionCriteria: g.completionCriteria || "",
        confirmedBy: g.confirmedById || null,
        milestones: Array.isArray(g.milestones)
          ? g.milestones.map((m) => ({
              id: m.id,
              title: m.title,
              completed: Boolean(m.isCompleted),
              dueDate: formatIsoDate(m.dueDate),
            }))
          : [],
      }))
    : [];

  const assignments = Array.isArray(raw.assignments)
    ? raw.assignments.map((a) => ({
        id: a.id,
        studentId: a.studentId || raw.id,
        title: a.title,
        description: a.description || "",
        personalInstruction: a.personalInstruction || "",
        category: a.category?.name || "General",
        priority: PRIORITY_TO_UI[a.priority] || a.priority || "Medium",
        status: ASSIGNMENT_STATUS_TO_UI[a.status] || a.status || "Not Started",
        rawStatus: a.status,
        deadline: formatIsoDate(a.currentDeadlineAt),
        originalDeadline: formatIsoDate(a.originalDeadlineAt),
        submissions: a.submissions || [],
        reviews: a.reviews || [],
      }))
    : [];

  const deadlines = Array.isArray(raw.deadlines)
    ? raw.deadlines.map((d) => ({
        id: d.id,
        studentId: d.studentId || raw.id,
        title: d.title,
        category: d.category || "Deadline",
        date: formatIsoDate(d.currentDueAt),
        originalDate: formatIsoDate(d.originalDueAt),
        completed: Boolean(d.completedAt),
        actualSubmittedAt: formatIsoDate(d.completedAt),
        history: d.history || [],
      }))
    : [];

  const documents = Array.isArray(raw.documents)
    ? raw.documents.map((doc) => ({
        id: doc.id,
        name: doc.title || doc.originalFilename || "Document",
        type: doc.documentType || doc.category || "Document",
        status:
          DOCUMENT_STATUS_TO_UI[doc.reviewStatus || doc.status] ||
          doc.reviewStatus ||
          "Pending",
        uploadedAt: formatIsoDate(doc.uploadedAt || doc.createdAt),
      }))
    : [];

  const universities = Array.isArray(raw.universityApplications)
    ? raw.universityApplications.map((app) => ({
        id: app.id,
        name: app.university?.name || "University",
        country: app.university?.country || "",
        intendedProgram: app.program?.name || app.intendedMajor || "",
        applicationType:
          APPLICATION_TYPE_TO_UI[app.applicationType] ||
          app.applicationType ||
          "Regular Decision",
        deadline: formatIsoDate(app.deadlineAt),
        status:
          APPLICATION_STATUS_TO_UI[app.status] || app.status || "Researching",
        rawStatus: app.status,
        requirementsCount: Array.isArray(app.requirements)
          ? app.requirements.length
          : 0,
      }))
    : [];

  const issues = Array.isArray(raw.issues)
    ? raw.issues.map((iss) => ({
        id: iss.id,
        title: iss.title,
        description: iss.description || "",
        category:
          ISSUE_CATEGORY_TO_UI[iss.category] || iss.category || "Other Issue",
        severity: PRIORITY_TO_UI[iss.severity] || iss.severity || "Medium",
        status: ISSUE_STATUS_TO_UI[iss.status] || iss.status || "Open",
        createdAt: formatIsoDate(iss.createdAt),
        history: iss.history || [],
      }))
    : [];

  const internalNotes = Array.isArray(raw.curatorNotes)
    ? raw.curatorNotes.map((n) => ({
        id: n.id,
        text: n.body,
        body: n.body,
        adminOnly: Boolean(n.adminOnly),
        author: n.author?.fullName || "Staff",
        role: n.author?.role || "STAFF",
        date: formatIsoDate(n.createdAt),
        createdAt: n.createdAt,
      }))
    : [];

  const completedGoalsCount = goals.filter((g) => g.status === "Completed").length;

  return {
    ...base,
    goals,
    goalsCount: goals.length,
    completedGoalsCount,
    assignments,
    deadlines,
    documents,
    universities,
    issues,
    internalNotes,
    schools: raw.schools || [],
    academicRecords: raw.academicRecords || [],
    testScores: raw.testScores || [],
    activities: raw.activities || [],
  };
}

export function mapCurator(raw) {
  if (!raw) return null;
  const user = raw.user || {};
  const fullName = user.fullName || raw.fullName || "Curator";
  const workload = raw.workload || {
    activeStudentCount: 0,
    activePrimaryCount: 0,
    activeSecondaryCount: 0,
    capacity: raw.capacity ?? 8,
    workloadUtilizationPercent: 0,
    averageStudentProgressPercent: 0,
  };

  const studentAssignments = Array.isArray(raw.studentAssignments)
    ? raw.studentAssignments.map((a) => ({
        assignmentId: a.assignmentId || a.id,
        assignmentRole: a.assignmentRole,
        isActive: a.isActive !== false,
        assignedAt: a.assignedAt || null,
        unassignedAt: a.unassignedAt || null,
        unassignReason: a.unassignReason || null,
        student: a.student ? mapStudentListItem(a.student) : null,
      }))
    : [];

  return {
    id: raw.id,
    userId: raw.userId || user.id || null,
    name: fullName,
    fullName,
    initials: user.initials || deriveInitials(fullName),
    email: user.email || raw.email || "",
    phone: user.phone || "",
    photoUrl: user.photoUrl || null,
    locale: user.locale || "EN",
    timezone: user.timezone || "UTC",
    specialization: raw.specialization || "",
    region: raw.region || "",
    capacity: raw.capacity ?? 8,
    rating: raw.rating ?? null,
    bio: raw.bio || "",
    rawStatus: raw.status || "ACTIVE",
    status: mapCuratorStatusToUi(raw.status),
    isArchived: Boolean(raw.archivedAt),
    archivedAt: raw.archivedAt || null,
    isActive: Boolean(user.isActive),
    workload,
    studentAssignments,
    historicalAssignmentsCount: raw.historicalAssignmentsCount ?? 0,
  };
}

export function mapCuratorAssignedStudentRow(raw) {
  if (!raw) return null;
  const student = mapStudentListItem(raw.student);
  return {
    assignmentId: raw.assignmentId || raw.id,
    assignmentRole: raw.assignmentRole,
    isActive: raw.isActive !== false,
    assignedAt: raw.assignedAt || null,
    unassignedAt: raw.unassignedAt || null,
    unassignReason: raw.unassignReason || null,
    student,
  };
}

export function normalizePaginatedResponse(response, mapper) {
  const rawData = Array.isArray(response?.data) ? response.data : [];
  const data = typeof mapper === "function" ? rawData.map(mapper) : rawData;
  const meta = {
    page: response?.meta?.page ?? 1,
    limit: response?.meta?.limit ?? (data.length || 20),
    total: response?.meta?.total ?? data.length,
    totalPages: response?.meta?.totalPages ?? 1,
  };
  return { data, meta };
}
