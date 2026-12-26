import { toSafeExternalUrl, toSafeHttpsUrl } from "./urlSafety.js";

const STUDENT_STATUS_TO_UI = {
  ACTIVE: "Active",
  ARCHIVED: "Archived",
};

const CURATOR_STATUS_TO_UI = {
  PENDING: "Pending",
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

export const ASSIGNMENT_STATUS_TO_UI = {
  ASSIGNED: "Assigned",
  NOT_STARTED: "Assigned",
  IN_PROGRESS: "In Progress",
  REQUIRES_CHECK: "Requires Check",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under Review",
  REVISION_REQUIRED: "Revision Required",
  APPROVED: "Approved",
  COMPLETED: "Approved",
  OVERDUE: "Overdue",
  NOT_ACCEPTED: "Not Accepted",
};

export const ASSIGNMENT_STATUS_OPTIONS = [
  { value: "ASSIGNED", label: "Assigned" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "REQUIRES_CHECK", label: "Requires Check" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "UNDER_REVIEW", label: "Under Review" },
  { value: "REVISION_REQUIRED", label: "Revision Required" },
  { value: "APPROVED", label: "Approved" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "NOT_ACCEPTED", label: "Not Accepted" },
];

export const REVIEW_DECISION_TO_UI = {
  UNDER_REVIEW: "Under Review",
  APPROVED: "Approved",
  REVISION_REQUIRED: "Revision Required",
  NOT_ACCEPTED: "Not Accepted",
};

export const REVIEW_DECISION_OPTIONS = [
  { value: "UNDER_REVIEW", label: "Under Review" },
  { value: "APPROVED", label: "Approved" },
  { value: "REVISION_REQUIRED", label: "Revision Required" },
  { value: "NOT_ACCEPTED", label: "Not Accepted" },
];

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

const VERIFICATION_STATUS_TO_UI = {
  PENDING: "Pending",
  UNDER_REVIEW: "Under Review",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
};

const ACTIVITY_CATEGORY_TO_UI = {
  EXTRACURRICULAR: "Extracurricular",
  PROJECT: "Project",
  RESEARCH: "Research",
  WORK_EXPERIENCE: "Work Experience",
  AWARD_HONOR: "Award / Honor",
  EXTERNAL_LINK: "External Link",
};

const REQUIREMENT_TYPE_TO_UI = {
  ESSAY: "Essay",
  TRANSCRIPT: "Transcript",
  TEST_SCORE: "Test Score",
  ENGLISH_TEST: "English Test",
  STANDARDIZED_TEST: "Standardized Test",
  RECOMMENDATION: "Recommendation",
  PORTFOLIO: "Portfolio",
  FINANCIAL_AID: "Financial Aid",
  APPLICATION_FORM: "Application Form",
  INTERVIEW: "Interview",
  OTHER: "Other",
};

const REQUIREMENT_STATUS_TO_UI = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  SUBMITTED: "Submitted",
  COMPLETED: "Completed",
  WAIVED: "Waived",
};

const REQUIREMENT_REVIEW_STATUS_TO_UI = {
  NOT_SUBMITTED: "Not Submitted",
  PENDING_REVIEW: "Pending Review",
  APPROVED: "Approved",
  REVISION_REQUIRED: "Revision Required",
};

const READINESS_STATUS_TO_UI = {
  NOT_READY: "Not Ready",
  IN_PROGRESS: "In Progress",
  READY_FOR_REVIEW: "Ready for Review",
  READY_TO_SUBMIT: "Ready to Submit",
};

export const GOAL_STAGE_OPTIONS = Object.entries(GOAL_STAGE_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const GOAL_STATUS_OPTIONS = Object.entries(GOAL_STATUS_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const PRIORITY_OPTIONS = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
];

export const TEST_TYPE_OPTIONS = [
  "SAT",
  "ACT",
  "IELTS",
  "TOEFL",
  "DUOLINGO",
  "AP",
  "IB",
  "TMUA",
  "TESTDAF",
  "OTHER",
];

export const PREDEFINED_EXAM_PRESETS = [
  { key: "IELTS", label: "IELTS", testType: "IELTS", category: "Language Proficiency", scoreFormat: "Band Score", maxScore: "9.0", placeholder: "e.g., 7.5" },
  { key: "SAT", label: "SAT", testType: "SAT", category: "Academic Entrance", scoreFormat: "Numerical", maxScore: "1600", placeholder: "e.g., 1510" },
  { key: "TOEFL", label: "TOEFL iBT", testType: "TOEFL", category: "Language Proficiency", scoreFormat: "Numerical", maxScore: "120", placeholder: "e.g., 108" },
  { key: "ACT", label: "ACT", testType: "ACT", category: "Academic Entrance", scoreFormat: "Numerical", maxScore: "36", placeholder: "e.g., 33" },
  { key: "DUOLINGO", label: "Duolingo English Test", testType: "DUOLINGO", category: "Language Proficiency", scoreFormat: "Numerical", maxScore: "160", placeholder: "e.g., 135" },
  { key: "PTE_ACADEMIC", label: "PTE Academic", testType: "OTHER", category: "Language Proficiency", scoreFormat: "Numerical", maxScore: "90", placeholder: "e.g., 76" },
  { key: "CAMBRIDGE_ENGLISH", label: "Cambridge English (C1/C2)", testType: "OTHER", category: "Language Proficiency", scoreFormat: "Level / Scale", maxScore: "230", placeholder: "e.g., C1 Advanced (192)" },
  { key: "CSCA", label: "CSCA", testType: "OTHER", category: "Academic Entrance", scoreFormat: "Custom", maxScore: "", placeholder: "e.g., 88% or Pass" },
  { key: "AP", label: "AP Exam", testType: "AP", category: "Subject / Standardized", scoreFormat: "Numerical", maxScore: "5", placeholder: "e.g., 5" },
  { key: "IB", label: "IB Diploma / Subject", testType: "IB", category: "Subject / Standardized", scoreFormat: "Numerical", maxScore: "45", placeholder: "e.g., 41" },
  { key: "GRE", label: "GRE", testType: "OTHER", category: "Academic Entrance", scoreFormat: "Numerical", maxScore: "340", placeholder: "e.g., 325" },
  { key: "GMAT", label: "GMAT", testType: "OTHER", category: "Academic Entrance", scoreFormat: "Numerical", maxScore: "805", placeholder: "e.g., 705" },
  { key: "HSK", label: "HSK (Chinese)", testType: "OTHER", category: "Language Proficiency", scoreFormat: "Level / Score", maxScore: "300", placeholder: "e.g., HSK 5 — 245/300" },
  { key: "JLPT", label: "JLPT (Japanese)", testType: "OTHER", category: "Language Proficiency", scoreFormat: "Level / Score", maxScore: "180", placeholder: "e.g., N2 — 142/180" },
  { key: "TOPIK", label: "TOPIK (Korean)", testType: "OTHER", category: "Language Proficiency", scoreFormat: "Level / Score", maxScore: "300", placeholder: "e.g., TOPIK II Level 5" },
  { key: "TMUA", label: "TMUA", testType: "TMUA", category: "Academic Entrance", scoreFormat: "Band Score", maxScore: "9.0", placeholder: "e.g., 6.8" },
  { key: "TESTDAF", label: "TestDaF", testType: "TESTDAF", category: "Language Proficiency", scoreFormat: "TDN Level", maxScore: "20", placeholder: "e.g., TDN 4x4" },
  { key: "CUSTOM", label: "Other / Custom Exam", testType: "OTHER", category: "Institution-Specific", scoreFormat: "Custom", maxScore: "", placeholder: "Enter any score format..." },
];

export const EXAM_CATEGORY_OPTIONS = [
  "Language Proficiency",
  "Academic Entrance",
  "Subject / Standardized",
  "Institution-Specific",
  "Other",
];

export const EXAM_RESULT_STATUS_TO_UI = {
  PLANNED: "Planned",
  REGISTERED: "Registered",
  AWAITING_RESULTS: "Awaiting Results",
  COMPLETED: "Completed",
  OFFICIAL: "Official",
  CANCELLED: "Cancelled",
};

export const EXAM_RESULT_STATUS_OPTIONS = Object.entries(EXAM_RESULT_STATUS_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const EXAM_SCORE_FORMAT_OPTIONS = [
  "Band Score",
  "Numerical",
  "Level / Score",
  "Percentage",
  "Pass / Fail",
  "Percentile",
  "Custom",
];

export const ACTIVITY_CATEGORY_OPTIONS = Object.entries(ACTIVITY_CATEGORY_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const VERIFICATION_STATUS_OPTIONS = Object.entries(VERIFICATION_STATUS_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const APPLICATION_TYPE_OPTIONS = Object.entries(APPLICATION_TYPE_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const APPLICATION_STATUS_OPTIONS = Object.entries(APPLICATION_STATUS_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const STUDENT_EDITABLE_APPLICATION_STATUSES = [
  "RESEARCHING",
  "SHORTLISTED",
  "APPLYING",
  "SUBMITTED",
];

export const REQUIREMENT_TYPE_OPTIONS = Object.entries(REQUIREMENT_TYPE_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

export const READINESS_STATUS_OPTIONS = Object.entries(READINESS_STATUS_TO_UI).map(
  ([value, label]) => ({ value, label }),
);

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
  if (status === "Pending" || status === "PENDING") return "PENDING";
  if (status === "Active" || status === "ACTIVE") return "ACTIVE";
  if (status === "On Leave" || status === "ON_LEAVE") return "ON_LEAVE";
  if (status === "Inactive" || status === "INACTIVE") return "INACTIVE";
  return undefined;
}

export function mapCuratorAssignment(raw) {
  if (!raw) return null;
  const curatorUser = raw.curator?.user || {};
  const curatorName = curatorUser.fullName || raw.curator?.fullName || "Curator";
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
    curatorName,
    curatorInitials: curatorUser.initials || deriveInitials(curatorName),
    curatorEmail: curatorUser.email || raw.curator?.email || "",
    curatorPhone: curatorUser.phone || raw.curator?.phone || "",
    curatorPhotoUrl: curatorUser.photoUrl || null,
    specialization: raw.curator?.specialization || "",
    region: raw.curator?.region || "",
    status: mapCuratorStatusToUi(raw.curator?.status),
    rawStatus: raw.curator?.status || "ACTIVE",
    bio: raw.curator?.bio || "",
    joinedAt: raw.curator?.joinedAt || null,
  };
}

export function mapMentorAssignment(raw) {
  if (!raw) return null;
  const mentorUser = raw.mentor?.user || {};
  const mentorName = mentorUser.fullName || raw.mentor?.fullName || "Mentor";
  return {
    id: raw.id,
    mentorId: raw.mentorId,
    studentId: raw.studentId,
    isActive: raw.isActive !== false,
    assignedAt: raw.assignedAt || null,
    unassignedAt: raw.unassignedAt || null,
    unassignReason: raw.unassignReason || null,
    assignedBy: raw.assignedBy || null,
    mentorName,
    mentorInitials: mentorUser.initials || deriveInitials(mentorName),
    mentorEmail: mentorUser.email || raw.mentor?.email || "",
    mentorPhone: mentorUser.phone || raw.mentor?.phone || "",
    mentorPhotoUrl: mentorUser.photoUrl || null,
    specialization: raw.mentor?.specialization || "",
    region: raw.mentor?.region || "",
    status: mapCuratorStatusToUi(raw.mentor?.status),
    rawStatus: raw.mentor?.status || "ACTIVE",
    bio: raw.mentor?.bio || "",
    joinedAt: raw.mentor?.joinedAt || null,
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

  const activeMentorAssignments = Array.isArray(raw.mentorAssignments)
    ? raw.mentorAssignments
        .filter((a) => a.isActive !== false)
        .map(mapMentorAssignment)
    : [];
  const assignedMentor = activeMentorAssignments[0] || null;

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
    lastSeenAt: user.lastSeenAt || raw.presence?.lastSeenAt || null,
    presence: raw.presence || null,
    rawStatus: raw.status || "ACTIVE",
    status: mapStudentStatusToUi(raw.status),
    isArchived: Boolean(raw.archivedAt) || raw.status === "ARCHIVED",
    archivedAt: raw.archivedAt || null,
    country: raw.country || "",
    city: raw.city || "",
    collegeListStatus: raw.collegeListStatus || "DRAFT",
    collegeListSubmittedAt: raw.collegeListSubmittedAt || null,
    collegeListReviewedAt: raw.collegeListReviewedAt || null,
    collegeListFeedback: raw.collegeListFeedback || "",
    collegeListStudentNote: raw.collegeListStudentNote || "",
    collegeListReviewedBy: raw.collegeListReviewedBy || null,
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
    citizenships: Array.isArray(raw.citizenships) ? raw.citizenships : [],
    citizenship: Array.isArray(raw.citizenships)
      ? raw.citizenships.join(", ")
      : "",
    parentPhone: raw.parentPhone || "",
    programStartDate: formatIsoDate(raw.programStartDate),
    programEndDate: formatIsoDate(raw.programEndDate),
    startDate: formatIsoDate(raw.programStartDate),
    endDate: formatIsoDate(raw.programEndDate),
    lastCuratorActivityAt: raw.lastCuratorActivityAt || null,
    joinedAt: formatIsoDate(raw.joinedAt || raw.createdAt),
    cycle: raw.admissionCycle?.name || "",
    admissionCycleId: raw.admissionCycleId || raw.admissionCycle?.id || null,
    group: primaryGroupMembership?.group?.name || "",
    groupId:
      primaryGroupMembership?.groupId || primaryGroupMembership?.group?.id || null,
    groupColor: primaryGroupMembership?.group?.color || "BLUE",
    subgroups: Array.isArray(raw.groupMemberships)
      ? raw.groupMemberships
          .filter((m) => !m.leftAt && m.group && !m.group.archivedAt && Boolean(m.group.parentGroupId))
          .map((m) => ({
            id: m.group.id,
            name: m.group.name,
            color: m.group.color || "BLUE",
            parentGroupId: m.group.parentGroupId,
            parentGroupName: m.group.parentGroup?.name || "",
          }))
      : [],
    groups: Array.isArray(raw.groupMemberships)
      ? raw.groupMemberships
          .filter((m) => !m.leftAt && m.group && !m.group.archivedAt)
          .map((m) => ({
            id: m.group.id,
            name: m.group.name,
            color: m.group.color || "BLUE",
            parentGroupId: m.group.parentGroupId || null,
            parentGroupName: m.group.parentGroup?.name || "",
          }))
      : [],
    curatorId: primaryAssignment?.curatorId || null,
    primaryCurator: primaryAssignment,
    secondaryCurators: secondaryAssignments,
    curatorAssignments: activeAssignments,
    mentorId: assignedMentor?.mentorId || null,
    assignedMentor,
    mentorAssignments: activeMentorAssignments,
    progress,
    colorTag: raw.colorTag || null,
    roadmapUrl: toSafeExternalUrl(raw.roadmapUrl),
    hasRoadmap: Boolean(toSafeExternalUrl(raw.roadmapUrl)),
    attentionReason: raw.attentionReason || "",
    gpa: academic.gpa || "",
    gradingScale: academic.gradingScale || "",
    satScore: academic.satScore || "",
    actScore: academic.actScore || "",
    ieltsScore: academic.ieltsScore || "",
    toeflScore: academic.toeflScore || "",
    intendedMajors: Array.isArray(academic.intendedMajors)
      ? academic.intendedMajors
      : [],
    academicSummary: academic.academicSummary || "",
  };
}

export function mapSchool(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    studentId: raw.studentId,
    name: raw.name || "",
    location: raw.location || "",
    years: raw.years || "",
    curriculum: raw.curriculum || "",
    isCurrent: Boolean(raw.isCurrent),
    startDate: formatIsoDate(raw.startDate),
    endDate: formatIsoDate(raw.endDate),
    gpa: raw.gpa || "",
    notes: raw.notes || "",
    createdAt: raw.createdAt || null,
  };
}

export function mapAcademicRecordHistoryEntry(raw) {
  if (!raw) return null;
  const term = raw.term || raw.previousTerm || "";
  const gpa = raw.gpa || raw.previousGpa || "";
  const classRank = raw.classRank || raw.previousClassRank || "";
  return {
    id: raw.id,
    term,
    previousTerm: term,
    academicYear: raw.academicYear || "",
    gpa,
    previousGpa: gpa,
    gradingScale: raw.gradingScale || "",
    classRank,
    previousClassRank: classRank,
    rawVerificationStatus: raw.verificationStatus || null,
    verificationStatus: raw.verificationStatus
      ? VERIFICATION_STATUS_TO_UI[raw.verificationStatus] || raw.verificationStatus
      : null,
    changeReason: raw.changeReason || "",
    changedById: raw.changedById || raw.changedBy?.id || null,
    changedByName: raw.changedBy?.fullName || null,
    changedByRole: raw.changedBy?.role || null,
    createdAt: raw.createdAt || null,
  };
}

export function mapAcademicRecord(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    studentId: raw.studentId,
    term: raw.term || "",
    academicYear: raw.academicYear || "",
    gpa: raw.gpa || "",
    gradingScale: raw.gradingScale || "",
    classRank: raw.classRank || "",
    notes: raw.notes || "",
    rawVerificationStatus: raw.verificationStatus || "PENDING",
    verificationStatus:
      VERIFICATION_STATUS_TO_UI[raw.verificationStatus] ||
      raw.verificationStatus ||
      "Pending",
    verifiedAt: raw.verifiedAt || null,
    history: Array.isArray(raw.history)
      ? raw.history.map(mapAcademicRecordHistoryEntry).filter(Boolean)
      : [],
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function mapTestScore(raw) {
  if (!raw) return null;
  const rawResultStatus = raw.resultStatus || "COMPLETED";
  return {
    id: raw.id,
    studentId: raw.studentId,
    testType: raw.testType || "OTHER",
    name: raw.name || raw.testType || "",
    examCategory: raw.examCategory || "",
    score: raw.score || "",
    maxScore: raw.maxScore || "",
    scoreFormat: raw.scoreFormat || "",
    sectionScores:
      raw.sectionScores && typeof raw.sectionScores === "object"
        ? raw.sectionScores
        : null,
    testDate: formatIsoDate(raw.testDate),
    registrationDate: formatIsoDate(raw.registrationDate),
    rawResultStatus,
    resultStatus: EXAM_RESULT_STATUS_TO_UI[rawResultStatus] || rawResultStatus,
    reportUrl: raw.reportUrl || "",
    documentId: raw.documentId || raw.document?.id || null,
    document: raw.document
      ? {
          id: raw.document.id,
          title: raw.document.title || raw.document.originalFileName || "Document",
          sourceType: raw.document.sourceType === "LINK" ? "LINK" : "FILE",
          isExternalLink: raw.document.sourceType === "LINK",
          externalUrl:
            raw.document.sourceType === "LINK"
              ? toSafeHttpsUrl(raw.document.externalUrl)
              : null,
          originalFileName: raw.document.originalFileName || "",
          mimeType: raw.document.mimeType || "",
          fileSizeBytes: Number(raw.document.fileSizeBytes ?? 0),
        }
      : null,
    notes: raw.notes || "",
    additionalDetails:
      raw.additionalDetails && typeof raw.additionalDetails === "object"
        ? raw.additionalDetails
        : null,
    createdById: raw.createdById || raw.createdBy?.id || null,
    createdByName: raw.createdBy?.fullName || "",
    createdByRole: raw.createdBy?.role || null,
    isVerified: Boolean(raw.isVerified),
    verifiedByName: raw.verifiedBy?.fullName || "",
    verifiedByRole: raw.verifiedBy?.role || null,
    verifiedAt: raw.verifiedAt || null,
    createdAt: raw.createdAt || null,
  };
}

export function mapStudentActivity(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    studentId: raw.studentId,
    rawCategory: raw.category || "EXTRACURRICULAR",
    category:
      ACTIVITY_CATEGORY_TO_UI[raw.category] || raw.category || "Extracurricular",
    title: raw.title || "",
    organization: raw.organization || "",
    role: raw.role || "",
    period: raw.period || "",
    hoursPerWeek: raw.hoursPerWeek ?? null,
    weeksPerYear: raw.weeksPerYear ?? null,
    recognitionLevel: raw.recognitionLevel || "",
    awardDate: formatIsoDate(raw.awardDate),
    impact: raw.impact || "",
    externalUrl: raw.externalUrl || "",
    createdAt: raw.createdAt || null,
  };
}

export function mapFullAcademicProfile(raw) {
  if (!raw) return null;
  const ap = raw.academicProfile || {};
  return {
    studentId: raw.id,
    grade: raw.grade || "",
    graduationYear: raw.graduationYear ?? null,
    major: raw.major || "",
    gpa: ap.gpa || "",
    gradingScale: ap.gradingScale || "",
    satScore: ap.satScore || "",
    actScore: ap.actScore || "",
    ieltsScore: ap.ieltsScore || "",
    toeflScore: ap.toeflScore || "",
    intendedMajors: Array.isArray(ap.intendedMajors) ? ap.intendedMajors : [],
    academicSummary: ap.academicSummary || "",
    schools: Array.isArray(raw.schools) ? raw.schools.map(mapSchool) : [],
    academicRecords: Array.isArray(raw.academicRecords)
      ? raw.academicRecords.map(mapAcademicRecord)
      : [],
    testScores: Array.isArray(raw.testScores)
      ? raw.testScores.map(mapTestScore)
      : [],
    activities: Array.isArray(raw.activities)
      ? raw.activities.map(mapStudentActivity)
      : [],
  };
}

export const MILESTONE_STATUS_TO_UI = {
  NOT_STARTED: "Not Started",
  IN_PROGRESS: "In Progress",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under Review",
  APPROVED: "Approved",
  NEEDS_REVISION: "Needs Revision",
};

export const MILESTONE_REVIEW_ACTION_TO_UI = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under Review",
  APPROVED: "Approved",
  NEEDS_REVISION: "Needs Revision",
};

export function mapMilestoneReview(raw) {
  if (!raw) return null;
  const rawAction = raw.action || "SUBMITTED";
  return {
    id: raw.id,
    milestoneId: raw.milestoneId || null,
    reviewerId: raw.reviewerId || raw.reviewer?.id || null,
    reviewerName: raw.reviewer?.fullName || null,
    reviewerRole: raw.reviewer?.role || null,
    rawAction,
    action: MILESTONE_REVIEW_ACTION_TO_UI[rawAction] || rawAction,
    rawPreviousStatus: raw.previousStatus || null,
    previousStatus: raw.previousStatus
      ? MILESTONE_STATUS_TO_UI[raw.previousStatus] || raw.previousStatus
      : null,
    rawNewStatus: raw.newStatus || null,
    newStatus: raw.newStatus
      ? MILESTONE_STATUS_TO_UI[raw.newStatus] || raw.newStatus
      : null,
    feedback: raw.feedback || "",
    createdAt: raw.createdAt || null,
    date: formatIsoDate(raw.createdAt),
  };
}

export function mapAssignmentChecklistItem(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    assignmentId: raw.assignmentId || null,
    title: raw.title || "",
    isCompleted: Boolean(raw.isCompleted),
    completed: Boolean(raw.isCompleted),
    completedAt: raw.completedAt || null,
    sortOrder: raw.sortOrder ?? 0,
  };
}

export function mapGoalMilestone(raw) {
  if (!raw) return null;
  const links = Array.isArray(raw.links)
    ? raw.links
        .filter((item) => item && typeof item.url === "string" && item.url.trim())
        .map((item) => ({
          title: item.title || item.url,
          url: item.url,
        }))
    : [];
  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments.map((att) => {
        const isExternalLink = att.document?.sourceType === "LINK";
        return {
          id: att.id,
          documentId: att.documentId,
          title:
            att.document?.title || att.document?.originalFileName || "Document",
          sourceType: isExternalLink ? "LINK" : "FILE",
          isExternalLink,
          externalUrl: isExternalLink
            ? toSafeHttpsUrl(att.document?.externalUrl)
            : null,
          originalFileName: att.document?.originalFileName || "",
          mimeType: att.document?.mimeType || "",
          fileSizeBytes: Number(att.document?.fileSizeBytes ?? 0),
          fileSize:
            !isExternalLink && att.document?.fileSizeBytes
              ? formatFileSize(Number(att.document.fileSizeBytes))
              : "",
        };
      })
    : [];
  const rawStatus =
    raw.status || (raw.isCompleted ? "APPROVED" : "NOT_STARTED");

  return {
    id: raw.id,
    goalId: raw.goalId,
    title: raw.title || "",
    description: raw.description || "",
    rawStatus,
    status: MILESTONE_STATUS_TO_UI[rawStatus] || rawStatus,
    isApproved: rawStatus === "APPROVED",
    isLocked: Boolean(raw.isLocked),
    completed: rawStatus === "APPROVED" || Boolean(raw.isCompleted),
    isCompleted: rawStatus === "APPROVED" || Boolean(raw.isCompleted),
    completedAt: raw.completedAt || null,
    dueDate: formatIsoDate(raw.dueAt || raw.dueDate),
    dueAt: raw.dueAt || null,
    sortOrder: raw.sortOrder ?? 0,
    curatorId: raw.curatorId || raw.curator?.id || null,
    curatorName: raw.curator?.user?.fullName || null,
    submittedAt: raw.submittedAt || null,
    submittedDate: formatIsoDate(raw.submittedAt),
    submissionNote: raw.submissionNote || "",
    reviewedById: raw.reviewedById || raw.reviewedBy?.id || null,
    reviewedByName: raw.reviewedBy?.fullName || null,
    reviewedAt: raw.reviewedAt || null,
    approvedAt: raw.approvedAt || null,
    approvedById: raw.approvedById || raw.approvedBy?.id || null,
    approvedByName: raw.approvedBy?.fullName || null,
    curatorFeedback: raw.curatorFeedback || "",
    links,
    attachments,
    reviews: Array.isArray(raw.reviews)
      ? raw.reviews.map(mapMilestoneReview).filter(Boolean)
      : [],
    assignments: (() => {
      const mapped = Array.isArray(raw.assignments)
        ? raw.assignments.map((a) => ({
            id: a.id,
            templateId: a.templateId || a.template?.id || null,
            categoryId: a.categoryId || a.category?.id || null,
            sortOrder: Number(a.sortOrder ?? 0),
            title: a.title || "",
            description: a.description || "",
            instructions: a.instructions || "",
            personalInstruction: a.personalInstruction || "",
            submissionRequirements: a.submissionRequirements || "",
            rawStatus: a.status || "ASSIGNED",
            status: ASSIGNMENT_STATUS_TO_UI[a.status] || a.status || "Assigned",
            deadlineAt: a.currentDeadlineAt || null,
            deadline: formatIsoDate(a.currentDeadlineAt),
            actualSubmittedAt: a.actualSubmittedAt || null,
            submittedDate: formatIsoDate(a.actualSubmittedAt),
            rawPriority: a.priority || "MEDIUM",
            priority: PRIORITY_TO_UI[a.priority] || a.priority || "Medium",
            creatorRole:
              a.creatorRole ||
              a.assignedBy?.role ||
              (a.mentorId && !a.curatorId ? "MENTOR" : a.curatorId ? "CURATOR" : "ADMIN"),
            assignedByName:
              a.assignedBy?.fullName ||
              a.mentor?.user?.fullName ||
              a.curator?.user?.fullName ||
              "",
            isOverdue: (() => {
              const nonOverdue = [
                "APPROVED",
                "NOT_ACCEPTED",
                "SUBMITTED",
                "UNDER_REVIEW",
                "REQUIRES_CHECK",
              ];
              if (nonOverdue.includes(a.status)) return false;
              const dlMs = a.currentDeadlineAt
                ? new Date(a.currentDeadlineAt).getTime()
                : NaN;
              if (!Number.isFinite(dlMs) || dlMs >= Date.now()) return false;
              if (
                a.status === "REVISION_REQUIRED" &&
                a.actualSubmittedAt &&
                new Date(a.actualSubmittedAt).getTime() <= dlMs
              ) {
                return false;
              }
              return a.status === "OVERDUE" || dlMs < Date.now();
            })(),
            checklistItems: Array.isArray(a.checklistItems)
              ? a.checklistItems.map(mapAssignmentChecklistItem).filter(Boolean)
              : [],
            externalLinks: Array.isArray(a.externalLinks) ? a.externalLinks : [],
          }))
        : [];
      mapped.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      return mapped;
    })(),
    taskCount: Array.isArray(raw.assignments) ? raw.assignments.length : 0,
    approvedTaskCount: Array.isArray(raw.assignments)
      ? raw.assignments.filter((a) => a.status === "APPROVED").length
      : 0,
    taskProgressPercent:
      Array.isArray(raw.assignments) && raw.assignments.length > 0
        ? Math.round(
            (raw.assignments.filter((a) => a.status === "APPROVED").length /
              raw.assignments.length) *
              100,
          )
        : rawStatus === "APPROVED"
          ? 100
          : 0,
    isLegacyTitleOnly: !Array.isArray(raw.assignments) || raw.assignments.length === 0,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function parseDecimalNumber(raw, fallback = 0) {
  if (raw === null || raw === undefined || raw === "") return fallback;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw === "string") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }
  if (typeof raw === "object") {
    if (typeof raw.toNumber === "function") {
      const n = raw.toNumber();
      return Number.isFinite(n) ? n : fallback;
    }
    if (Array.isArray(raw.d) && typeof raw.e === "number" && typeof raw.s === "number") {
      // Fallback parser for raw Decimal.js internal shape { s, e, d }
      const digits = raw.d
        .map((chunk, idx) => (idx === 0 ? String(chunk) : String(chunk).padStart(7, "0")))
        .join("");
      const exp = raw.e + 1;
      const numStr =
        exp <= 0
          ? `0.${"0".repeat(-exp)}${digits}`
          : exp >= digits.length
            ? `${digits}${"0".repeat(exp - digits.length)}`
            : `${digits.slice(0, exp)}.${digits.slice(exp)}`;
      const n = Number(numStr) * (raw.s < 0 ? -1 : 1);
      return Number.isFinite(n) ? n : fallback;
    }
  }
  return fallback;
}

export function mapGoal(raw) {
  if (!raw) return null;
  const milestones = Array.isArray(raw.milestones)
    ? raw.milestones.map(mapGoalMilestone)
    : [];
  const studentAssignments = Array.isArray(raw.student?.curatorAssignments)
    ? raw.student.curatorAssignments
    : [];
  const activePrimaryCurator =
    studentAssignments.find((a) => a.assignmentRole === "PRIMARY") ||
    studentAssignments[0] ||
    null;
  const curatorName =
    activePrimaryCurator?.curator?.user?.fullName ||
    raw.curator?.user?.fullName ||
    "";
  const ownerRole =
    raw.ownerRole ||
    raw.creatorRole ||
    raw.createdBy?.role ||
    (raw.mentorId && !raw.curatorId ? "MENTOR" : raw.curatorId ? "CURATOR" : "ADMIN");
  const mentorName = raw.mentor?.user?.fullName || "";
  const createdByName =
    raw.createdBy?.fullName ||
    (ownerRole === "MENTOR" ? mentorName : raw.curator?.user?.fullName) ||
    "";
  return {
    id: raw.id,
    studentId: raw.studentId,
    studentName: raw.student?.user?.fullName || "",
    studentEmail: raw.student?.user?.email || "",
    curatorId: ownerRole === "MENTOR" ? null : (raw.curatorId || activePrimaryCurator?.curatorId || null),
    curatorName: ownerRole === "MENTOR" ? "" : curatorName,
    mentorId: raw.mentorId || raw.mentor?.id || null,
    mentorName,
    creatorRole: ownerRole,
    ownerRole,
    createdById: raw.createdById || raw.createdBy?.id || null,
    createdByName,
    createdByRole: raw.createdBy?.role || ownerRole,
    canManage: typeof raw.canManage === "boolean" ? raw.canManage : undefined,
    title: raw.title || "",
    description: raw.description || "",
    category: raw.category || "",
    rawStage: raw.stage || "DISCOVERY",
    stage: GOAL_STAGE_TO_UI[raw.stage] || raw.stage || "Discovery",
    rawPriority: raw.priority || "MEDIUM",
    priority: PRIORITY_TO_UI[raw.priority] || raw.priority || "Medium",
    weight: parseDecimalNumber(raw.weight, 20),
    targetDate: formatIsoDate(raw.targetDate),
    progress: Number(raw.progressPercent ?? 0),
    progressPercent: Number(raw.progressPercent ?? 0),
    rawStatus: raw.status || "NOT_STARTED",
    status: GOAL_STATUS_TO_UI[raw.status] || raw.status || "Not Started",
    completionCriteria: raw.completionCriteria || "",
    notes: raw.notes || "",
    studentProgressNote: raw.studentProgressNote || "",
    curatorFeedback: raw.curatorFeedback || "",
    planVersion: Number(raw.planVersion ?? 1),
    requireSequential: Boolean(raw.requireSequential),
    confirmedById: raw.confirmedById || null,
    confirmedByName: raw.confirmedBy?.fullName || null,
    confirmedAt: raw.confirmedAt || null,
    submittedForReviewAt: raw.submittedForReviewAt || null,
    archivedAt: raw.archivedAt || null,
    milestones,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export const GOAL_HISTORY_ACTION_TO_UI = {
  CREATED: "Created",
  UPDATED: "Updated",
  SUBMITTED_FOR_REVIEW: "Submitted for Review",
  APPROVED: "Approved",
  REVISION_REQUESTED: "Revision Requested",
  ARCHIVED: "Archived",
};

export function mapGoalHistoryEntry(raw) {
  if (!raw) return null;
  const rawAction = raw.actionType || raw.action || "";
  return {
    id: raw.id,
    goalId: raw.goalId || null,
    planVersion: Number(raw.planVersion ?? 1),
    rawAction,
    action: GOAL_HISTORY_ACTION_TO_UI[rawAction] || rawAction || "Updated",
    previousStatus: raw.previousStatus
      ? GOAL_STATUS_TO_UI[raw.previousStatus] || raw.previousStatus
      : null,
    newStatus: raw.newStatus
      ? GOAL_STATUS_TO_UI[raw.newStatus] || raw.newStatus
      : null,
    previousWeight:
      raw.previousWeight !== undefined && raw.previousWeight !== null
        ? parseDecimalNumber(raw.previousWeight, null)
        : null,
    newWeight:
      raw.newWeight !== undefined && raw.newWeight !== null
        ? parseDecimalNumber(raw.newWeight, null)
        : null,
    feedback: raw.feedback || raw.note || "",
    changedById: raw.changedById || raw.changedBy?.id || null,
    changedByName: raw.changedBy?.fullName || null,
    changedByRole: raw.changedBy?.role || null,
    createdAt: raw.createdAt || null,
  };
}

export function mapUniversityProgram(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    universityId: raw.universityId,
    name: raw.name || "",
    degreeLevel: raw.degreeLevel || "",
    major: raw.major || "",
    description: raw.description || "",
    tuitionInfo: raw.tuitionInfo || "",
    admissionRequirements: raw.admissionRequirements || "",
    applicationDeadlineAt: formatIsoDate(raw.applicationDeadlineAt),
  };
}

export function mapCatalogUniversity(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    name: raw.name || "",
    country: raw.country || "",
    city: raw.city || "",
    collegeListStatus: raw.collegeListStatus || "DRAFT",
    collegeListSubmittedAt: raw.collegeListSubmittedAt || null,
    collegeListReviewedAt: raw.collegeListReviewedAt || null,
    collegeListFeedback: raw.collegeListFeedback || "",
    collegeListStudentNote: raw.collegeListStudentNote || "",
    collegeListReviewedBy: raw.collegeListReviewedBy || null,
    location: [raw.city, raw.country].filter(Boolean).join(", "),
    website: raw.website || "",
    description: raw.description || "",
    universityType: raw.universityType || "",
    applicationFee: raw.applicationFee || "",
    tuitionInfo: raw.tuitionInfo || "",
    financialAidAvailable: Boolean(raw.financialAidAvailable),
    financialAidInfo: raw.financialAidInfo || "",
    englishProficiencyReq: raw.englishProficiencyReq || "",
    standardizedTestPolicy: raw.standardizedTestPolicy || "",
    applicationDeadlines:
      raw.applicationDeadlines && typeof raw.applicationDeadlines === "object"
        ? raw.applicationDeadlines
        : null,
    admissionRequirements:
      raw.admissionRequirements && typeof raw.admissionRequirements === "object"
        ? raw.admissionRequirements
        : null,
    programs: Array.isArray(raw.programs)
      ? raw.programs.map(mapUniversityProgram)
      : [],
    applicationsCount: raw._count?.applications ?? 0,
    archivedAt: raw.archivedAt || null,
  };
}

export function mapAdmissionCycle(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    name: raw.name || "",
    status: raw.status || "ACTIVE",
    startDate: formatIsoDate(raw.startDate),
    endDate: formatIsoDate(raw.endDate),
    deadlineAt: formatIsoDate(raw.deadlineAt),
    description: raw.description || "",
    isDefault: Boolean(raw.isDefault),
    studentCount: raw.studentCount ?? raw._count?.students ?? 0,
    applicationCount: raw.applicationCount ?? raw._count?.applications ?? 0,
    archivedAt: raw.archivedAt || null,
    isArchived: Boolean(raw.archivedAt),
  };
}

export function mapApplicationRequirement(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    applicationId: raw.applicationId,
    title: raw.title || "",
    description: raw.description || "",
    rawRequirementType: raw.requirementType || "OTHER",
    requirementType:
      REQUIREMENT_TYPE_TO_UI[raw.requirementType] ||
      raw.requirementType ||
      "Other",
    rawStatus: raw.status || "PENDING",
    status:
      REQUIREMENT_STATUS_TO_UI[raw.status] || raw.status || "Pending",
    rawReviewStatus: raw.reviewStatus || "NOT_SUBMITTED",
    reviewStatus:
      REQUIREMENT_REVIEW_STATUS_TO_UI[raw.reviewStatus] ||
      raw.reviewStatus ||
      "Not Submitted",
    reviewFeedback: raw.reviewFeedback || "",
    dueAt: formatIsoDate(raw.dueAt),
    submittedAt: raw.submittedAt || null,
    reviewedAt: raw.reviewedAt || null,
    responsibleName: raw.responsibleName || raw.responsibleUser?.fullName || "",
    reviewerName: raw.reviewer?.fullName || null,
    document: raw.document || null,
    notes: raw.notes || "",
  };
}

export function mapUniversityApplication(raw) {
  if (!raw) return null;
  const requirements = Array.isArray(raw.requirements)
    ? raw.requirements.map(mapApplicationRequirement)
    : [];
  const reqProgress = raw.requirementProgress || {
    total: requirements.length,
    completed: requirements.filter(
      (r) => r.rawStatus === "COMPLETED" || r.rawStatus === "WAIVED",
    ).length,
    pendingReview: requirements.filter((r) => r.rawStatus === "SUBMITTED").length,
    completionPercent:
      requirements.length > 0
        ? Math.round(
            (requirements.filter(
              (r) => r.rawStatus === "COMPLETED" || r.rawStatus === "WAIVED",
            ).length /
              requirements.length) *
              100,
          )
        : 0,
  };

  return {
    id: raw.id,
    studentId: raw.studentId,
    universityId: raw.universityId,
    university: raw.university ? mapCatalogUniversity(raw.university) : null,
    name: raw.university?.name || "University",
    country: raw.university?.country || "",
    city: raw.university?.city || "",
    location: [raw.university?.city, raw.university?.country]
      .filter(Boolean)
      .join(", "),
    website: raw.university?.website || "",
    programId: raw.programId || null,
    programName: raw.program?.name || "",
    intendedProgramName: raw.intendedProgramName || "",
    intendedProgram:
      raw.program?.name || raw.intendedProgramName || raw.major || "",
    major: raw.major || raw.program?.major || "",
    admissionCycleId: raw.admissionCycleId || null,
    admissionCycleName: raw.admissionCycle?.name || "",
    rawApplicationType: raw.applicationType || "REGULAR_DECISION",
    applicationType:
      APPLICATION_TYPE_TO_UI[raw.applicationType] ||
      raw.applicationType ||
      "Regular Decision",
    deadline: formatIsoDate(raw.deadlineAt),
    deadlineAt: raw.deadlineAt || null,
    submittedAt: formatIsoDate(raw.submittedAt),
    rawStatus: raw.status || "RESEARCHING",
    status: APPLICATION_STATUS_TO_UI[raw.status] || raw.status || "Researching",
    rawReadinessStatus: raw.readinessStatus || "NOT_READY",
    readinessStatus:
      READINESS_STATUS_TO_UI[raw.readinessStatus] ||
      raw.readinessStatus ||
      "Not Ready",
    readinessReviewedByName: raw.readinessReviewedBy?.fullName || null,
    readinessReviewedAt: raw.readinessReviewedAt || null,
    notes: raw.notes || "",
    internalNotes:
      raw.internalNotes !== undefined ? raw.internalNotes || "" : undefined,
    requirements,
    requirementsCount: requirements.length,
    requirementProgress: reqProgress,
    createdAt: raw.createdAt || null,
  };
}

export function mapActivityLog(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    category: raw.category || "system",
    actionType: raw.actionType || "",
    description: raw.actionDescription || "",
    entityType: raw.entityType || "",
    entityId: raw.entityId || null,
    studentId: raw.studentId || null,
    curatorId: raw.curatorId || null,
    actorUserId: raw.actorUserId || null,
    createdAt: raw.createdAt || null,
    date: formatIsoDate(raw.createdAt),
  };
}

export function formatFileSize(bytes) {
  const num = Number(bytes ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "0 B";
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function mapAssignmentCategory(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    name: raw.name || "",
    archivedAt: raw.archivedAt || null,
    isArchived: Boolean(raw.archivedAt),
    templatesCount: raw._count?.templates ?? 0,
    assignmentsCount: raw._count?.assignments ?? 0,
    createdAt: raw.createdAt || null,
  };
}

export function mapAssignmentTemplate(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    title: raw.title || "",
    titleRu: raw.titleRu || "",
    description: raw.description || "",
    descriptionRu: raw.descriptionRu || "",
    instructions: raw.instructions || "",
    targetCountries: Array.isArray(raw.targetCountries) ? raw.targetCountries : [],
    educationLevels: Array.isArray(raw.educationLevels) ? raw.educationLevels : [],
    programStage: raw.programStage || "",
    assignmentType: raw.assignmentType || "CORE",
    subcategory: raw.subcategory || "",
    estimatedMinutes:
      raw.estimatedMinutes !== null && raw.estimatedMinutes !== undefined
        ? Number(raw.estimatedMinutes)
        : null,
    submissionFormat: raw.submissionFormat || "",
    visibility: raw.visibility || "PUBLISHED",
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    categoryId: raw.categoryId || raw.category?.id || null,
    category: raw.category?.name || "General",
    rawPriority: raw.priority || "MEDIUM",
    priority: PRIORITY_TO_UI[raw.priority] || raw.priority || "Medium",
    defaultDays: Number(raw.defaultDays ?? 7),
    currentVersion: Number(raw.currentVersion ?? 1),
    createdById: raw.createdById || raw.createdBy?.id || null,
    createdByName: raw.createdBy?.fullName || "",
    archivedAt: raw.archivedAt || null,
    isArchived: Boolean(raw.archivedAt),
    assignmentsCount: raw._count?.studentAssignments ?? 0,
    versionsCount: raw._count?.versions ?? (Array.isArray(raw.versions) ? raw.versions.length : 1),
    versions: Array.isArray(raw.versions) ? raw.versions : [],
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
    updatedDate: formatIsoDate(raw.updatedAt || raw.createdAt),
  };
}

export function mapSubmissionAttachment(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    submissionId: raw.submissionId || null,
    documentId: raw.documentId || raw.document?.id || null,
    fileName: raw.fileName || raw.document?.originalFileName || raw.document?.title || "Attachment",
    name: raw.fileName || raw.document?.originalFileName || raw.document?.title || "Attachment",
    mimeType: raw.mimeType || raw.document?.mimeType || "application/octet-stream",
    fileSizeBytes: Number(raw.fileSizeBytes ?? raw.document?.fileSizeBytes ?? 0),
    size: formatFileSize(raw.fileSizeBytes ?? raw.document?.fileSizeBytes ?? 0),
    storageKey: raw.storageKey || "",
    documentTitle: raw.document?.title || null,
    createdAt: raw.createdAt || null,
  };
}

export function mapAssignmentReview(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    assignmentId: raw.assignmentId || null,
    submissionId: raw.submissionId || raw.submission?.id || null,
    submissionAttemptNumber: raw.submission?.attemptNumber ?? null,
    reviewerId: raw.reviewerId || raw.reviewer?.id || null,
    reviewerName: raw.reviewer?.fullName || "Reviewer",
    reviewerInitials: raw.reviewer?.initials || "RV",
    reviewerRole: raw.reviewer?.role || null,
    rawDecision: raw.decision || "UNDER_REVIEW",
    decision: REVIEW_DECISION_TO_UI[raw.decision] || raw.decision || "Under Review",
    feedback: raw.feedback || "",
    rejectionReason: raw.rejectionReason || "",
    isAdminOverride: Boolean(raw.isAdminOverride),
    overrideReason: raw.overrideReason || "",
    reviewedAt: raw.reviewedAt || raw.createdAt || null,
    reviewedDate: formatIsoDate(raw.reviewedAt || raw.createdAt),
    comments: Array.isArray(raw.comments)
      ? raw.comments.map(mapReviewComment).filter(Boolean)
      : [],
  };
}

export function mapReviewComment(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    assignmentId: raw.assignmentId || null,
    reviewId: raw.reviewId || null,
    authorId: raw.authorId || raw.author?.id || null,
    authorName: raw.author?.fullName || "User",
    authorInitials: raw.author?.initials || "US",
    authorRole: raw.author?.role || null,
    body: raw.body || "",
    createdAt: raw.createdAt || null,
  };
}

export function mapAssignmentSubmission(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    assignmentId: raw.assignmentId || raw.assignment?.id || null,
    assignmentTitle: raw.assignment?.title || "",
    studentId: raw.studentId || null,
    attemptNumber: Number(raw.attemptNumber ?? 1),
    textContent: raw.textContent || "",
    text: raw.textContent || "",
    externalLink: raw.externalLink || "",
    structuredResponse:
      raw.structuredResponse && typeof raw.structuredResponse === "object"
        ? raw.structuredResponse
        : null,
    submittedAt: raw.submittedAt || raw.createdAt || null,
    submittedDate: formatIsoDate(raw.submittedAt || raw.createdAt),
    isLate: Boolean(raw.isLate),
    daysLate: Number(raw.daysLate ?? 0),
    attachments: Array.isArray(raw.attachments)
      ? raw.attachments.map(mapSubmissionAttachment).filter(Boolean)
      : [],
    reviews: Array.isArray(raw.reviews)
      ? raw.reviews.map(mapAssignmentReview).filter(Boolean)
      : [],
  };
}

export function mapAssignment(raw) {
  if (!raw) return null;
  const submissions = Array.isArray(raw.submissions)
    ? raw.submissions.map(mapAssignmentSubmission).filter(Boolean)
    : [];
  const reviews = Array.isArray(raw.reviews)
    ? raw.reviews.map(mapAssignmentReview).filter(Boolean)
    : [];
  const comments = Array.isArray(raw.reviewComments)
    ? raw.reviewComments.map(mapReviewComment).filter(Boolean)
    : [];
  const latestReview = reviews[0] || null;
  const latestSubmission = submissions[0] || null;

  const studentCurators = Array.isArray(raw.student?.curatorAssignments)
    ? raw.student.curatorAssignments
    : [];
  const primaryStudentCurator =
    studentCurators.find((a) => a.assignmentRole === "PRIMARY") ||
    studentCurators[0] ||
    null;
  const studentMentors = Array.isArray(raw.student?.mentorAssignments)
    ? raw.student.mentorAssignments
    : [];
  const activeStudentMentor = studentMentors[0] || null;

  const creatorRole =
    raw.creatorRole ||
    raw.ownerRole ||
    raw.assignedBy?.role ||
    (raw.mentorId && !raw.curatorId
      ? "MENTOR"
      : raw.curatorId
        ? "CURATOR"
        : "ADMIN");

  const assignedByName =
    raw.assignedBy?.fullName ||
    (creatorRole === "MENTOR"
      ? raw.mentor?.user?.fullName
      : creatorRole === "CURATOR"
        ? raw.curator?.user?.fullName
        : "") ||
    "";

  const responsibleReviewerName =
    raw.responsibleReviewer?.fullName || assignedByName || "";
  const responsibleReviewerRole =
    raw.responsibleReviewer?.role || creatorRole;

  const NON_OVERDUE_RAW_STATUSES = new Set([
    "APPROVED",
    "NOT_ACCEPTED",
    "SUBMITTED",
    "UNDER_REVIEW",
    "REQUIRES_CHECK",
  ]);
  const computedIsOverdue = (() => {
    if (NON_OVERDUE_RAW_STATUSES.has(raw.status)) return false;
    if (typeof raw.isOverdue === "boolean") return raw.isOverdue;
    const dlMs = raw.currentDeadlineAt
      ? new Date(raw.currentDeadlineAt).getTime()
      : NaN;
    if (!Number.isFinite(dlMs) || dlMs >= Date.now()) return false;
    if (
      raw.status === "REVISION_REQUIRED" &&
      raw.actualSubmittedAt &&
      new Date(raw.actualSubmittedAt).getTime() <= dlMs
    ) {
      return false;
    }
    return raw.status === "OVERDUE" || dlMs < Date.now();
  })();

  return {
    id: raw.id,
    templateId: raw.templateId || raw.template?.id || null,
    templateTitle: raw.template?.title || "",
    templateVersionNumber: raw.templateVersion?.versionNumber ?? null,
    distributionBatchId: raw.distributionBatchId || null,
    studentId: raw.studentId || raw.student?.id || null,
    studentName: raw.student?.user?.fullName || "",
    studentEmail: raw.student?.user?.email || "",
    // Independent ownership fields (never attribute Mentor assignments to the student's Curator)
    curatorId: raw.curatorId || raw.curator?.id || null,
    curatorName: raw.curator?.user?.fullName || "",
    mentorId: raw.mentorId || raw.mentor?.id || null,
    mentorName: raw.mentor?.user?.fullName || "",
    studentCuratorId: primaryStudentCurator?.curatorId || null,
    studentCuratorName: primaryStudentCurator?.curator?.user?.fullName || "",
    studentMentorId: activeStudentMentor?.mentorId || null,
    studentMentorName: activeStudentMentor?.mentor?.user?.fullName || "",
    assignedById: raw.assignedById || raw.assignedBy?.id || null,
    assignedByName,
    assignedByRole: creatorRole,
    creatorRole,
    ownerRole: creatorRole,
    creatorName: assignedByName,
    responsibleReviewerId:
      raw.responsibleReviewerId || raw.responsibleReviewer?.id || raw.assignedById || null,
    responsibleReviewerName,
    responsibleReviewerRole,
    rejectedAt: raw.rejectedAt || null,
    rejectedDate: formatIsoDate(raw.rejectedAt),
    rejectedById: raw.rejectedById || raw.rejectedBy?.id || null,
    rejectedByName: raw.rejectedBy?.fullName || "",
    rejectedByRole: raw.rejectedBy?.role || null,
    rejectionReason: raw.rejectionReason || latestReview?.rejectionReason || "",
    missedDeadlineCount: Number(raw.missedDeadlineCount ?? 0),
    lastMissedDeadlineAt: raw.lastMissedDeadlineAt || null,
    canManage:
      typeof raw.canManage === "boolean" ? raw.canManage : undefined,
    canReview:
      typeof raw.canReview === "boolean" ? raw.canReview : undefined,
    isAdminOverrideEligible: Boolean(raw.isAdminOverrideEligible),
    goalId: raw.goalId || raw.goal?.id || null,
    goalTitle: raw.goal?.title || "",
    milestoneId: raw.milestoneId || raw.milestone?.id || null,
    milestoneTitle: raw.milestone?.title || "",
    milestoneRawStatus: raw.milestone?.status || null,
    milestoneStatus: raw.milestone?.status
      ? MILESTONE_STATUS_TO_UI[raw.milestone.status] || raw.milestone.status
      : "",
    milestoneDueAt: raw.milestone?.dueAt || null,
    milestoneDueDate: formatIsoDate(raw.milestone?.dueAt),
    meetingId: raw.meetingId || raw.meeting?.id || null,
    meetingTitle: raw.meeting?.title || "",
    meetingScheduledStartAt: raw.meeting?.scheduledStartAt || null,
    categoryId: raw.categoryId || raw.category?.id || null,
    category: raw.category?.name || "General",
    title: raw.title || "",
    description: raw.description || "",
    instructions: raw.instructions || raw.template?.instructions || "",
    personalInstruction: raw.personalInstruction || "",
    submissionRequirements:
      raw.submissionRequirements || raw.template?.submissionFormat || "",
    externalLinks: Array.isArray(raw.externalLinks)
      ? raw.externalLinks
          .filter((l) => l && typeof l.url === "string" && l.url.trim())
          .map((l) => ({
            title: l.title || l.url,
            url: l.url,
          }))
      : [],
    checklistItems: Array.isArray(raw.checklistItems)
      ? raw.checklistItems.map(mapAssignmentChecklistItem).filter(Boolean)
      : [],
    rawPriority: raw.priority || "MEDIUM",
    priority: PRIORITY_TO_UI[raw.priority] || raw.priority || "Medium",
    rawStatus: raw.status || "ASSIGNED",
    status: ASSIGNMENT_STATUS_TO_UI[raw.status] || raw.status || "Assigned",
    sortOrder: Number(raw.sortOrder ?? 0),
    isOverdue: computedIsOverdue,
    allowResubmission: raw.allowResubmission !== false,
    initialDeadlineAt: raw.initialDeadlineAt || null,
    originalDeadline: formatIsoDate(raw.initialDeadlineAt || raw.originalDeadlineAt),
    currentDeadlineAt: raw.currentDeadlineAt || null,
    deadline: formatIsoDate(raw.currentDeadlineAt),
    actualSubmittedAt: raw.actualSubmittedAt || null,
    submittedDate: formatIsoDate(raw.actualSubmittedAt),
    rescheduleCount: Number(raw.rescheduleCount ?? 0),
    revisionCount: Number(raw.revisionCount ?? 0),
    assignmentRole: raw.assignmentRole || null,
    archivedAt: raw.archivedAt || null,
    isArchived: Boolean(raw.archivedAt),
    submissions,
    latestSubmission,
    reviews,
    latestReview,
    feedback: latestReview?.feedback || "",
    comments,
    deadlineHistory: Array.isArray(raw.deadlineHistory)
      ? raw.deadlineHistory.map((h) => ({
          id: h.id,
          previousDueAt: formatIsoDate(h.previousDueAt),
          newDueAt: formatIsoDate(h.newDueAt),
          reason: h.reason || "",
          changedByName: h.changedBy?.fullName || "",
          changedAt: h.changedAt || null,
        }))
      : [],
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function mapAssignmentDistributionBatch(raw) {
  if (!raw) return null;
  const assignments = Array.isArray(raw.assignments) ? raw.assignments : [];
  return {
    id: raw.id,
    templateId: raw.templateId || raw.template?.id || null,
    templateTitle:
      raw.template?.title || assignments[0]?.title || "Custom Assignment",
    assignedById: raw.assignedById || raw.assignedBy?.id || null,
    assignedByName: raw.assignedBy?.fullName || "",
    goalId: raw.goalId || raw.goal?.id || null,
    goalTitle: raw.goal?.title || "",
    milestoneId: raw.milestoneId || raw.milestone?.id || null,
    milestoneTitle: raw.milestone?.title || "",
    targetLabel: raw.targetLabel || `${assignments.length} student(s)`,
    deadlineSummary: raw.deadlineSummary || "—",
    assignedAt: raw.assignedAt || null,
    assignedDate: formatIsoDate(raw.assignedAt),
    assignedCount: assignments.length,
    assignments: assignments.map((a) => ({
      id: a.id,
      title: a.title || "",
      studentId: a.studentId,
      studentName: a.student?.user?.fullName || "",
      status: ASSIGNMENT_STATUS_TO_UI[a.status] || a.status || "Assigned",
      deadline: formatIsoDate(a.currentDeadlineAt),
    })),
  };
}

export function mapAssignmentHistory(raw) {
  if (!raw) return null;
  return {
    assignmentId: raw.assignmentId,
    activityLogs: Array.isArray(raw.activityLogs)
      ? raw.activityLogs.map((l) => ({
          ...mapActivityLog(l),
          actorName: l.actor?.fullName || l.actorUser?.fullName || "",
          actorRole: l.actor?.role || l.actorUser?.role || null,
          metadata: l.metadata || null,
        }))
      : [],
    deadlineHistory: Array.isArray(raw.deadlineHistory)
      ? raw.deadlineHistory.map((h) => ({
          id: h.id,
          previousDueAt: formatIsoDate(h.previousDueAt),
          newDueAt: formatIsoDate(h.newDueAt),
          reason: h.reason || "",
          changedByName: h.changedBy?.fullName || "",
          changedAt: h.changedAt || null,
        }))
      : [],
    submissions: Array.isArray(raw.submissions) ? raw.submissions : [],
    reviews: Array.isArray(raw.reviews)
      ? raw.reviews.map(mapAssignmentReview).filter(Boolean)
      : [],
  };
}

export function mapStudentDetail(raw) {
  if (!raw) return null;
  const base = mapStudentListItem(raw);

  const goals = Array.isArray(raw.goals) ? raw.goals.map(mapGoal) : [];

  const assignments = Array.isArray(raw.assignments)
    ? raw.assignments.map((a) =>
        mapAssignment({ ...a, studentId: a.studentId || raw.id }),
      )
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
    ? raw.universityApplications.map(mapUniversityApplication)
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
    assignmentOverview: raw.assignmentOverview || null,
    deadlines,
    documents,
    universities,
    issues,
    internalNotes,
    schools: Array.isArray(raw.schools) ? raw.schools.map(mapSchool) : [],
    academicRecords: Array.isArray(raw.academicRecords)
      ? raw.academicRecords.map(mapAcademicRecord)
      : [],
    testScores: Array.isArray(raw.testScores)
      ? raw.testScores.map(mapTestScore)
      : [],
    activities: Array.isArray(raw.activities)
      ? raw.activities.map(mapStudentActivity)
      : [],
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
    activatedAt: raw.activatedAt || null,
    lastLoginAt: user.lastLoginAt || null,
    lastSeenAt: user.lastSeenAt || raw.presence?.lastSeenAt || null,
    presence: raw.presence || null,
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

export function mapMentor(raw) {
  if (!raw) return null;
  const user = raw.user || {};
  const fullName = user.fullName || raw.fullName || "Mentor";
  const workload = raw.workload || {
    activeStudentCount: 0,
    capacity: raw.capacity ?? 50,
    workloadUtilizationPercent: 0,
    averageStudentProgressPercent: 0,
  };

  const studentAssignments = Array.isArray(raw.studentAssignments)
    ? raw.studentAssignments.map((a) => ({
        assignmentId: a.assignmentId || a.id,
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
    capacity: raw.capacity ?? 50,
    rating: raw.rating ?? null,
    bio: raw.bio || "",
    rawStatus: raw.status || "ACTIVE",
    status: mapCuratorStatusToUi(raw.status),
    activatedAt: raw.activatedAt || null,
    lastLoginAt: user.lastLoginAt || null,
    lastSeenAt: user.lastSeenAt || raw.presence?.lastSeenAt || null,
    presence: raw.presence || null,
    isArchived: Boolean(raw.archivedAt),
    archivedAt: raw.archivedAt || null,
    isActive: Boolean(user.isActive),
    workload,
    studentAssignments,
    activityLogs: Array.isArray(raw.activityLogs) ? raw.activityLogs : [],
    historicalAssignmentsCount: raw.historicalAssignmentsCount ?? 0,
  };
}

export function mapMentorAssignedStudentRow(raw) {
  if (!raw) return null;
  const student = mapStudentListItem(raw.student);
  return {
    assignmentId: raw.assignmentId || raw.id,
    assignmentRole: "PRIMARY",
    isActive: raw.isActive !== false,
    assignedAt: raw.assignedAt || null,
    unassignedAt: raw.unassignedAt || null,
    unassignReason: raw.unassignReason || null,
    student,
  };
}

export function mapStudentGroup(raw) {
  if (!raw) return null;
  const members = Array.isArray(raw.members)
    ? raw.members.map((m) => ({
        membershipId: m.membershipId || m.id,
        studentId: m.studentId,
        joinedAt: m.joinedAt || null,
        studentName: m.fullName || m.studentName || "Student",
        studentEmail: m.email || m.studentEmail || "",
        studentInitials: m.initials || deriveInitials(m.fullName || ""),
        targetCountry: m.targetCountry || "",
      }))
    : Array.isArray(raw.memberships)
      ? raw.memberships
          .filter((m) => !m.leftAt && m.student)
          .map((m) => ({
            membershipId: m.id,
            studentId: m.studentId || m.student?.id,
            joinedAt: m.joinedAt || null,
            studentName: m.student?.user?.fullName || "Student",
            studentEmail: m.student?.user?.email || "",
            studentInitials:
              m.student?.user?.initials ||
              deriveInitials(m.student?.user?.fullName || ""),
            targetCountry: m.student?.targetCountry || "",
          }))
      : [];
  return {
    id: raw.id,
    name: raw.name || "",
    category: raw.category || "General",
    color: raw.color || "BLUE",
    parentGroupId: raw.parentGroupId || null,
    parentGroup: raw.parentGroup || null,
    isSubgroup: Boolean(raw.parentGroupId),
    subgroupCount: Number(raw.subgroupCount ?? raw._count?.subgroups ?? 0),
    description: raw.description || "",
    memberCount: raw.memberCount ?? raw._count?.memberships ?? members.length,
    members,
    archivedAt: raw.archivedAt || null,
    isArchived: Boolean(raw.archivedAt),
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function mapDeadline(raw) {
  if (!raw) return null;
  const currentDueAt = raw.currentDueAt || raw.dueAt || null;
  const now = Date.now();
  const dueMs = currentDueAt ? new Date(currentDueAt).getTime() : null;
  const isCompleted = Boolean(raw.isCompleted || raw.actualCompletedAt);
  const linkedStatus = raw.assignment?.status || null;
  const isSubmittedAwaitingReview =
    linkedStatus === "REQUIRES_CHECK" ||
    linkedStatus === "SUBMITTED" ||
    linkedStatus === "UNDER_REVIEW" ||
    linkedStatus === "APPROVED" ||
    linkedStatus === "NOT_ACCEPTED";
  const isOverdue =
    isCompleted || isSubmittedAwaitingReview
      ? false
      : typeof raw.isOverdue === "boolean"
        ? raw.isOverdue
        : dueMs !== null && dueMs < now;
  const studentName = raw.student?.user?.fullName || raw.studentName || "";
  const ownerRole =
    raw.ownerRole ||
    raw.assignment?.creatorRole ||
    (raw.assignment?.mentorId && !raw.assignment?.curatorId
      ? "MENTOR"
      : raw.assignment?.curatorId
        ? "CURATOR"
        : raw.createdBy?.role || "ADMIN");
  const ownerName =
    raw.ownerName ||
    raw.assignment?.assignedBy?.fullName ||
    (ownerRole === "MENTOR"
      ? raw.assignment?.mentor?.user?.fullName
      : ownerRole === "CURATOR"
        ? raw.assignment?.curator?.user?.fullName
        : null) ||
    raw.createdBy?.fullName ||
    "";
  return {
    id: raw.id,
    studentId: raw.studentId || raw.student?.id || null,
    studentName,
    studentEmail: raw.student?.user?.email || "",
    studentInitials: raw.student?.user?.initials || deriveInitials(studentName),
    assignmentId: raw.assignmentId || null,
    assignmentTitle: raw.assignment?.title || null,
    assignmentStatus: raw.assignment?.status || null,
    ownerRole,
    ownerName,
    curatorId: raw.curatorId || raw.assignment?.curatorId || null,
    mentorId: raw.mentorId || raw.assignment?.mentorId || null,
    goalId: raw.goalId || null,
    goalTitle: raw.goal?.title || null,
    applicationId: raw.applicationId || null,
    title: raw.title || "",
    category: raw.category || "General",
    initialDueAt: raw.initialDueAt || currentDueAt,
    initialDate: formatIsoDate(raw.initialDueAt || currentDueAt),
    currentDueAt,
    date: formatIsoDate(currentDueAt),
    actualCompletedAt: raw.actualCompletedAt || null,
    completedDate: formatIsoDate(raw.actualCompletedAt),
    rescheduleCount: Number(raw.rescheduleCount ?? 0),
    historicalOverdue: Boolean(raw.historicalOverdue),
    isUrgent: Boolean(raw.isUrgent),
    isCompleted,
    isSubmittedAwaitingReview,
    isOverdue,
    notes: raw.notes || "",
    createdByName: raw.createdBy?.fullName || "",
    createdByRole: raw.createdBy?.role || null,
    history: Array.isArray(raw.history)
      ? raw.history.map((h) => ({
          id: h.id,
          previousDueAt: h.previousDueAt,
          previousDate: formatIsoDate(h.previousDueAt),
          newDueAt: h.newDueAt,
          newDate: formatIsoDate(h.newDueAt),
          reason: h.reason || "",
          changedByName: h.changedBy?.fullName || "Staff",
          changedAt: h.changedAt || h.createdAt || null,
        }))
      : [],
    archivedAt: raw.archivedAt || null,
    createdAt: raw.createdAt || null,
  };
}

export function mapIssue(raw) {
  if (!raw) return null;
  const studentName = raw.student?.user?.fullName || "";
  return {
    id: raw.id,
    studentId: raw.studentId || raw.student?.id || null,
    studentName,
    studentEmail: raw.student?.user?.email || "",
    rawCategory: raw.category || "OTHER_ISSUE",
    category:
      ISSUE_CATEGORY_TO_UI[raw.category] ||
      (raw.category === "OTHER_ISSUE" ? "Other Issue" : raw.category) ||
      "Other Issue",
    title: raw.title || "",
    description: raw.description || "",
    rawSeverity: raw.severity || "MEDIUM",
    severity: PRIORITY_TO_UI[raw.severity] || raw.severity || "Medium",
    rawStatus: raw.status || "OPEN",
    status: ISSUE_STATUS_TO_UI[raw.status] || raw.status || "Open",
    curatorComment: raw.curatorComment || "",
    nextAction: raw.nextAction || "",
    relatedAssignmentId: raw.relatedAssignmentId || null,
    relatedDeadlineId: raw.relatedDeadlineId || null,
    reportedByName: raw.reportedBy?.fullName || "Staff",
    resolvedByName: raw.resolvedBy?.fullName || null,
    resolvedAt: raw.resolvedAt || null,
    resolvedDate: formatIsoDate(raw.resolvedAt),
    createdAt: raw.createdAt || null,
    createdDate: formatIsoDate(raw.createdAt),
    history: Array.isArray(raw.history)
      ? raw.history.map((h) => ({
          id: h.id,
          previousStatus: h.previousStatus || null,
          newStatus: h.newStatus || null,
          previousSeverity: h.previousSeverity || null,
          newSeverity: h.newSeverity || null,
          comment: h.comment || "",
          changedByName: h.changedBy?.fullName || "Staff",
          createdAt: h.createdAt || null,
        }))
      : [],
  };
}

export function mapDocument(raw) {
  if (!raw) return null;
  const studentName = raw.student?.user?.fullName || "";
  const isExternalLink =
    raw.sourceType === "LINK" ||
    Boolean(raw.isExternalLink) ||
    raw.storageProvider === "external-link";
  const safeExternalUrl = isExternalLink
    ? toSafeHttpsUrl(raw.externalUrl)
    : null;
  let linkProvider = null;
  if (safeExternalUrl) {
    try {
      const parsed = new URL(safeExternalUrl);
      const host = parsed.hostname.toLowerCase();
      if (host === "docs.google.com") {
        linkProvider = parsed.pathname.startsWith("/spreadsheets/")
          ? "Google Sheets"
          : parsed.pathname.startsWith("/presentation/")
            ? "Google Slides"
            : "Google Docs";
      } else if (host === "drive.google.com") {
        linkProvider = "Google Drive";
      } else if (
        host === "notion.so" ||
        host.endsWith(".notion.so") ||
        host === "notion.site" ||
        host.endsWith(".notion.site")
      ) {
        linkProvider = "Notion";
      } else {
        linkProvider = host.replace(/^www\./, "");
      }
    } catch {
      linkProvider = "External Link";
    }
  }
  return {
    id: raw.id,
    studentId: raw.studentId || null,
    studentName,
    title: raw.title || raw.originalFileName || "Document",
    name: raw.title || raw.originalFileName || "Document",
    description: raw.description || "",
    category: raw.category || "",
    sourceType: isExternalLink ? "LINK" : "FILE",
    isExternalLink,
    externalUrl: safeExternalUrl,
    linkProvider,
    rawDocumentType: raw.documentType || "OTHER",
    documentType: raw.documentType || "OTHER",
    rawVerificationStatus: raw.verificationStatus || "PENDING",
    verificationStatus:
      DOCUMENT_STATUS_TO_UI[raw.verificationStatus] ||
      raw.verificationStatus ||
      "Pending",
    status:
      DOCUMENT_STATUS_TO_UI[raw.verificationStatus] ||
      raw.verificationStatus ||
      "Pending",
    originalFileName: raw.originalFileName || "",
    mimeType: raw.mimeType || "application/octet-stream",
    fileSizeBytes: Number(raw.fileSizeBytes ?? 0),
    fileSizeLabel: isExternalLink
      ? linkProvider || "External Link"
      : formatFileSize(raw.fileSizeBytes ?? 0),
    storageProvider: raw.storageProvider || "metadata-only",
    hasBinaryObject: !isExternalLink && Boolean(raw.hasBinaryObject),
    fileMissing: !isExternalLink && Boolean(raw.fileMissing),
    downloadUrl: !isExternalLink ? raw.downloadUrl || null : null,
    uploadedById: raw.uploadedById || raw.uploadedBy?.id || null,
    uploadedByName: raw.uploadedBy?.fullName || "User",
    uploadedByRole: raw.uploadedBy?.role || null,
    verifiedByName: raw.verifiedBy?.fullName || null,
    uploadedAt: raw.uploadedAt || raw.createdAt || null,
    uploadedDate: formatIsoDate(raw.uploadedAt || raw.createdAt),
    verifiedAt: raw.verifiedAt || null,
    verifiedDate: formatIsoDate(raw.verifiedAt),
    archivedAt: raw.archivedAt || null,
  };
}

export function mapResourceCategory(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    name: raw.name || "",
    resourcesCount: raw._count?.resources ?? 0,
    archivedAt: raw.archivedAt || null,
  };
}

export function mapResource(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    categoryId: raw.categoryId || raw.category?.id || null,
    category: raw.category?.name || "General",
    title: raw.title || "",
    description: raw.description || "",
    content: raw.content || "",
    language: raw.language || "en",
    resourceType: raw.resourceType || "GUIDE",
    visibility: raw.visibility || "PUBLISHED",
    audienceType: raw.audienceType || "ALL_STUDENTS",
    targetGroupId: raw.targetGroupId || null,
    targetGroupName: raw.targetGroup?.name || null,
    targetStudentId: raw.targetStudentId || null,
    targetStudentName: raw.targetStudent?.user?.fullName || null,
    externalUrl: raw.externalUrl || "",
    documentId: raw.documentId || null,
    document: raw.document ? mapDocument(raw.document) : null,
    createdById: raw.createdById || raw.createdBy?.id || null,
    createdByName: raw.createdBy?.fullName || "WISE Team",
    bookmarksCount: raw._count?.bookmarks ?? 0,
    isBookmarked: Boolean(raw.isBookmarked),
    lessonProgress: raw.lessonProgress || null,
    publishedAt: raw.publishedAt || raw.createdAt || null,
    publishedDate: formatIsoDate(raw.publishedAt || raw.createdAt),
    archivedAt: raw.archivedAt || null,
  };
}

export function mapNotification(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    recipientUserId: raw.recipientUserId || null,
    senderUserId: raw.senderUserId || null,
    senderName: raw.sender?.fullName || "WISE System",
    senderRole: raw.sender?.role || null,
    broadcastId: raw.broadcastId || null,
    eventType: raw.eventType || "NEW_PLAN_VERSION",
    title: raw.title || "",
    message: raw.message || "",
    relatedEntityType: raw.relatedEntityType || null,
    relatedEntityId: raw.relatedEntityId || null,
    targetHref: raw.targetHref || null,
    adminHref: raw.adminHref || null,
    isRead: Boolean(raw.isRead),
    readAt: raw.readAt || null,
    emailStatus: raw.emailStatus || null,
    sentAt: raw.sentAt || raw.createdAt || null,
    sentDate: formatIsoDate(raw.sentAt || raw.createdAt),
  };
}

export function mapNotificationBroadcast(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    senderUserId: raw.senderUserId || null,
    senderName: raw.sender?.fullName || "Staff",
    eventType: raw.eventType || "NEW_PLAN_VERSION",
    title: raw.title || "",
    message: raw.message || "",
    recipientScope: raw.recipientScope || "ALL_STUDENTS",
    targetGroupId: raw.targetGroupId || null,
    targetGroupName: raw.targetGroup?.name || null,
    targetStudentId: raw.targetStudentId || null,
    targetStudentName: raw.targetStudent?.user?.fullName || null,
    totalRecipients: Number(raw.totalRecipients ?? 0),
    sentAt: raw.sentAt || raw.createdAt || null,
    sentDate: formatIsoDate(raw.sentAt || raw.createdAt),
  };
}

export const STUDENT_REQUEST_TYPE_TO_UI = {
  ESSAY_REVIEW: "Essay Review",
  DOCUMENT_CHECK: "Document Check",
  COLLEGE_LIST_REVIEW: "College List Review",
  DEADLINE_EXTENSION: "Deadline Extension",
  GENERAL: "General Request",
};

export const STUDENT_REQUEST_STATUS_TO_UI = {
  PENDING_REVIEW: "Pending Review",
  PENDING: "Pending Review",
  RESUBMITTED: "Resubmitted",
  REVISION_REQUIRED: "Revision Required",
  APPROVED: "Approved",
  ARCHIVED: "Archived",
};

export function mapStudentRequestCategory(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    nameEn: raw.nameEn || "",
    nameRu: raw.nameRu || raw.nameEn || "",
    description: raw.description || "",
    descriptionRu: raw.descriptionRu || raw.description || "",
    color: raw.color || "#0ea5e9",
    isActive: raw.isActive !== false,
    sortOrder: Number(raw.sortOrder ?? 0),
    requestsCount: Number(raw._count?.requests ?? 0),
    archivedAt: raw.archivedAt || null,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function mapStudentRequest(raw) {
  if (!raw) return null;
  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments
        .map((att) => ({
          id: att.id,
          documentId: att.documentId || att.document?.id || null,
          title:
            att.document?.title ||
            att.document?.originalFilename ||
            att.document?.originalFileName ||
            "Attachment",
          originalFilename:
            att.document?.originalFilename ||
            att.document?.originalFileName ||
            "",
          mimeType: att.document?.mimeType || "",
          fileSize:
            att.document?.fileSize ??
            (att.document?.fileSizeBytes ? Number(att.document.fileSizeBytes) : null),
          downloadUrl:
            att.documentId || att.document?.id
              ? `/documents/${att.documentId || att.document?.id}/download`
              : null,
        }))
        .filter((a) => a.documentId)
    : [];
  const mappedCategory = raw.category
    ? mapStudentRequestCategory(raw.category)
    : null;

  return {
    id: raw.id,
    studentId: raw.studentId,
    studentName: raw.student?.user?.fullName || "",
    studentEmail: raw.student?.user?.email || "",
    curatorId: raw.curatorId || raw.curator?.id || null,
    curatorName: raw.curator?.user?.fullName || "",
    mentorId: raw.mentorId || raw.mentor?.id || null,
    mentorName: raw.mentor?.user?.fullName || "",
    targetRole: raw.targetRole || null,
    canReview: typeof raw.canReview === "boolean" ? raw.canReview : undefined,
    title: raw.title || "",
    description: raw.description || "",
    categoryId: raw.categoryId || mappedCategory?.id || null,
    category: mappedCategory,
    rawRequestType: raw.requestType || "GENERAL",
    requestType:
      STUDENT_REQUEST_TYPE_TO_UI[raw.requestType] ||
      raw.requestType ||
      "General Request",
    rawStatus: raw.status || "PENDING",
    status: STUDENT_REQUEST_STATUS_TO_UI[raw.status] || raw.status || "Pending Review",
    deadlineAt: raw.deadlineAt || null,
    deadline: formatIsoDate(raw.deadlineAt),
    curatorFeedback: raw.feedback ?? raw.curatorFeedback ?? "",
    links: Array.isArray(raw.links)
      ? raw.links
          .map((l) => ({
            title: l?.title || l?.url || "Link",
            url: l?.url || "",
          }))
          .filter((l) => l.url)
      : [],
    reviewedById: raw.reviewedById || null,
    reviewedByName: raw.reviewedBy?.fullName || null,
    reviewedByRole: raw.reviewedBy?.role || null,
    reviewedAt: raw.reviewedAt || null,
    submittedAt: raw.submittedAt || raw.createdAt || null,
    submittedDate: formatIsoDate(raw.submittedAt || raw.createdAt),
    resubmittedAt: raw.resubmittedAt || null,
    revisionCount: Number(raw.revisionCount ?? 0),
    attachments,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export const MEETING_STATUS_TO_UI = {
  SCHEDULED: "Scheduled",
  RESCHEDULED: "Rescheduled",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function mapMeetingStaffTask(t) {
  if (!t) return null;
  const rawStatus =
    t.status || (t.isCompleted ? "COMPLETED" : "PENDING");
  const statusLabelMap = {
    PENDING: "Pending",
    IN_PROGRESS: "In Progress",
    COMPLETED: "Completed",
  };
  return {
    id: t.id,
    meetingId: t.meetingId || null,
    ownerUserId: t.ownerUserId || null,
    ownerName: t.ownerUser?.fullName || "",
    studentId: t.studentId || t.student?.id || t.meeting?.student?.id || null,
    studentName:
      t.student?.user?.fullName || t.meeting?.student?.user?.fullName || "",
    meetingTitle: t.meeting?.title || "",
    meetingStartAt: t.meeting?.scheduledStartAt || null,
    title: t.title || "",
    description: t.description || "",
    notes: t.notes || "",
    dueAt: t.dueAt || null,
    dueDate: formatIsoDate(t.dueAt),
    rawPriority: t.priority || "MEDIUM",
    priority: PRIORITY_TO_UI[t.priority] || t.priority || "Medium",
    rawStatus,
    status: statusLabelMap[rawStatus] || rawStatus,
    isCompleted: rawStatus === "COMPLETED" || Boolean(t.isCompleted),
    completedAt: t.completedAt || null,
    createdAt: t.createdAt || null,
    updatedAt: t.updatedAt || null,
  };
}

export function mapMeeting(raw) {
  if (!raw) return null;
  const startAt = raw.scheduledStartAt || raw.startAt || null;
  const startDateObj = startAt ? new Date(startAt) : null;
  const dateKey =
    startDateObj && !Number.isNaN(startDateObj.getTime())
      ? `${startDateObj.getFullYear()}-${String(startDateObj.getMonth() + 1).padStart(2, "0")}-${String(startDateObj.getDate()).padStart(2, "0")}`
      : formatIsoDate(startAt);
  return {
    id: raw.id,
    title: raw.title || "",
    topic: raw.topic || "",
    notes: raw.notes || "",
    meetingUrl: raw.meetingUrl || "",
    curatorId: raw.curatorId || raw.curator?.id || null,
    curatorUserId: raw.curator?.userId || raw.curator?.user?.id || null,
    curatorName: raw.curator?.user?.fullName || "",
    curatorTimezone: raw.curator?.user?.timezone || "UTC",
    mentorId: raw.mentorId || raw.mentor?.id || null,
    mentorUserId: raw.mentor?.userId || raw.mentor?.user?.id || null,
    mentorName: raw.mentor?.user?.fullName || "",
    mentorTimezone: raw.mentor?.user?.timezone || "UTC",
    hostRole: raw.mentorId || raw.mentor ? "MENTOR" : "CURATOR",
    hostName: raw.mentor?.user?.fullName || raw.curator?.user?.fullName || "",
    studentId: raw.studentId || raw.student?.id || null,
    studentUserId: raw.student?.userId || raw.student?.user?.id || null,
    studentName: raw.student?.user?.fullName || "",
    studentEmail: raw.student?.user?.email || "",
    studentTimezone: raw.student?.user?.timezone || "UTC",
    scheduledStartAt: startAt,
    scheduledEndAt: raw.scheduledEndAt || null,
    date: formatIsoDate(startAt),
    localDateKey: dateKey,
    durationMinutes: Number(raw.durationMinutes ?? 30),
    slotId: raw.availabilitySlot?.id || raw.slotId || null,
    slotTimezone: raw.availabilitySlot?.timezone || null,
    rawStatus: raw.status || "SCHEDULED",
    status: MEETING_STATUS_TO_UI[raw.status] || raw.status || "Scheduled",
    cancelledReason: raw.cancelledReason || "",
    cancelledAt: raw.cancelledAt || null,
    meetingSummary: raw.meetingSummary || "",
    topicsDiscussed: raw.topicsDiscussed || "",
    studentProgress: raw.studentProgress || "",
    problemsOrQuestions: raw.problemsOrQuestions || "",
    additionalComments: raw.additionalComments || "",
    internalStaffNotes:
      raw.internalStaffNotes !== undefined ? raw.internalStaffNotes || "" : undefined,
    notesPublished: Boolean(raw.notesPublished),
    notesPublishedAt: raw.notesPublishedAt || null,
    notesUpdatedAt: raw.notesUpdatedAt || null,
    notesUpdatedByName: raw.notesUpdatedBy?.fullName || "",
    followUpTasks: Array.isArray(raw.followUpTasks)
      ? raw.followUpTasks.map((t) => ({
          id: t.id,
          meetingId: t.meetingId || raw.id,
          title: t.title || "",
          description: t.description || "",
          additionalInstructions: t.additionalInstructions || "",
          deadlineAt: t.deadlineAt || null,
          deadlineDate: formatIsoDate(t.deadlineAt),
          rawPriority: t.priority || "MEDIUM",
          priority: PRIORITY_TO_UI[t.priority] || t.priority || "Medium",
          isPublished: Boolean(t.isPublished),
          publishedAt: t.publishedAt || null,
          isCompleted: Boolean(t.isCompleted),
          completedAt: t.completedAt || null,
          createdByName: t.createdBy?.fullName || "",
          createdAt: t.createdAt || null,
          updatedAt: t.updatedAt || null,
        }))
      : [],
    staffTasks: Array.isArray(raw.staffTasks)
      ? raw.staffTasks.map(mapMeetingStaffTask).filter(Boolean)
      : [],
    homeworkAssignments: Array.isArray(raw.homeworkAssignments)
      ? raw.homeworkAssignments.map((hw) => ({
          id: hw.id,
          title: hw.title || "",
          description: hw.description || "",
          instructions: hw.instructions || "",
          rawPriority: hw.priority || "MEDIUM",
          priority: PRIORITY_TO_UI[hw.priority] || hw.priority || "Medium",
          rawStatus: hw.status || "ASSIGNED",
          status: ASSIGNMENT_STATUS_TO_UI[hw.status] || hw.status || "Assigned",
          initialDeadlineAt: hw.initialDeadlineAt || null,
          currentDeadlineAt: hw.currentDeadlineAt || null,
          deadlineDate: formatIsoDate(hw.currentDeadlineAt),
          creatorRole: hw.creatorRole || null,
          assignedByName: hw.assignedBy?.fullName || "",
          createdAt: hw.createdAt || null,
          updatedAt: hw.updatedAt || null,
        }))
      : [],
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

export function buildExamHeadlineItems(source) {
  if (!source) return [];
  const items = [];
  const seenKeys = new Set();

  const scores = Array.isArray(source.testScores) ? source.testScores : [];
  for (const ts of scores) {
    if (!ts) continue;
    const displayName = String(ts.name || ts.testType || "Exam").trim();
    const key = displayName.toLowerCase();
    seenKeys.add(key);
    if (ts.testType) seenKeys.add(String(ts.testType).toLowerCase());
    items.push({
      id: ts.id || `exam-${key}-${items.length}`,
      name: displayName,
      score: ts.score || "",
      maxScore: ts.maxScore || "",
      scoreFormat: ts.scoreFormat || "",
      examCategory: ts.examCategory || "",
      rawResultStatus: ts.rawResultStatus || "COMPLETED",
      resultStatus: ts.resultStatus || "Completed",
      testDate: ts.testDate || "",
      targetScore: ts.additionalDetails?.targetScore || "",
      notes: ts.notes || "",
      isVerified: Boolean(ts.isVerified),
      isLegacyHeadline: false,
      raw: ts,
    });
  }

  const legacyPairs = [
    { key: "sat", label: "SAT", value: source.satScore, maxScore: "1600" },
    { key: "act", label: "ACT", value: source.actScore, maxScore: "36" },
    { key: "ielts", label: "IELTS", value: source.ieltsScore, maxScore: "9.0" },
    { key: "toefl", label: "TOEFL", value: source.toeflScore, maxScore: "120" },
  ];

  for (const legacy of legacyPairs) {
    const val = String(legacy.value || "").trim();
    if (!val || seenKeys.has(legacy.key)) continue;
    items.push({
      id: `legacy-${legacy.key}`,
      name: legacy.label,
      score: val,
      maxScore: legacy.maxScore,
      scoreFormat: legacy.key === "ielts" ? "Band Score" : "Numerical",
      examCategory:
        legacy.key === "ielts" || legacy.key === "toefl"
          ? "Language Proficiency"
          : "Academic Entrance",
      rawResultStatus: "COMPLETED",
      resultStatus: "Completed",
      testDate: "",
      targetScore: "",
      notes: "",
      isVerified: false,
      isLegacyHeadline: true,
      raw: null,
    });
  }

  return items;
}

export function normalizePaginatedResponse(response, mapper) {
  const rawData = Array.isArray(response?.data)
    ? response.data
    : Array.isArray(response?.items)
      ? response.items
      : Array.isArray(response)
        ? response
        : [];
  const data = typeof mapper === "function" ? rawData.map(mapper).filter(Boolean) : rawData;
  const rawMeta = response?.meta || {};

  const parsedPage = Number(rawMeta.page);
  const parsedLimit = Number(rawMeta.limit);
  const parsedTotal = Number(rawMeta.total);
  const parsedTotalPages = Number(rawMeta.totalPages);

  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;
  const limit = Number.isFinite(parsedLimit) && parsedLimit >= 1 ? parsedLimit : 20;
  const total = Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : data.length;
  const totalPages =
    Number.isFinite(parsedTotalPages) && parsedTotalPages >= 1
      ? parsedTotalPages
      : Math.max(1, Math.ceil(total / limit));
  const hasNextPage =
    typeof rawMeta.hasNextPage === "boolean"
      ? rawMeta.hasNextPage
      : page < totalPages;
  const hasPreviousPage =
    typeof rawMeta.hasPreviousPage === "boolean"
      ? rawMeta.hasPreviousPage
      : page > 1;

  return {
    data,
    meta: { page, limit, total, totalPages, hasNextPage, hasPreviousPage },
  };
}
