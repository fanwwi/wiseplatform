import { HttpStatus } from '@nestjs/common';

const FIELD_LABELS: Record<string, string> = {
  meetingSummary: 'Meeting Summary',
  topicsDiscussed: 'Topics Discussed',
  studentProgress: 'Student Progress',
  problemsOrQuestions: 'Problems or Questions',
  additionalComments: 'Additional Comments',
  internalStaffNotes: 'Internal Staff Notes',
  internalNotes: 'Internal Notes',
  title: 'Title',
  titleRu: 'Russian Title',
  name: 'Name',
  nameEn: 'English Name',
  nameRu: 'Russian Name',
  fullName: 'Full Name',
  firstName: 'First Name',
  lastName: 'Last Name',
  email: 'Email',
  password: 'Password',
  currentPassword: 'Current Password',
  newPassword: 'New Password',
  phone: 'Phone Number',
  parentPhone: 'Parent Phone Number',
  topic: 'Discussion Topic',
  notes: 'Notes',
  note: 'Note',
  description: 'Description',
  descriptionRu: 'Russian Description',
  instructions: 'Instructions',
  additionalInstructions: 'Additional Instructions',
  personalInstruction: 'Personal Instructions',
  submissionRequirements: 'Submission Requirements',
  submissionNote: 'Submission Note',
  feedback: 'Feedback',
  curatorComment: 'Curator Comment',
  historyComment: 'Comment',
  reason: 'Reason',
  changeReason: 'Change Reason',
  rescheduleReason: 'Reschedule Reason',
  rejectionReason: 'Rejection Reason',
  overrideReason: 'Override Reason',
  attentionReason: 'Attention Reason',
  meetingUrl: 'Meeting Link',
  externalUrl: 'External Link',
  externalLink: 'External Link',
  externalVideoUrl: 'Video Link',
  url: 'Link',
  website: 'Website',
  photoUrl: 'Photo URL',
  reportUrl: 'Report Link',
  roadmapUrl: 'Roadmap Link',
  scheduledStartAt: 'Meeting Date & Time',
  durationMinutes: 'Meeting Duration',
  slotDurationMinutes: 'Slot Duration',
  deadlineAt: 'Deadline',
  defaultDeadlineAt: 'Default Deadline',
  currentDeadlineAt: 'Current Deadline',
  applicationDeadlineAt: 'Application Deadline',
  dueAt: 'Due Date',
  newDueAt: 'New Due Date',
  startAt: 'Start Time',
  endAt: 'End Time',
  startDate: 'Start Date',
  endDate: 'End Date',
  startTime: 'Start Time',
  endTime: 'End Time',
  date: 'Date',
  targetDate: 'Target Date',
  testDate: 'Test Date',
  awardDate: 'Award Date',
  registrationDate: 'Registration Date',
  programStartDate: 'Program Start Date',
  programEndDate: 'Program End Date',
  timezone: 'Timezone',
  defaultTimezone: 'Default Timezone',
  locale: 'Language',
  language: 'Language',
  country: 'Country',
  targetCountry: 'Target Country',
  targetCountries: 'Target Countries',
  city: 'City',
  region: 'Region',
  citizenship: 'Citizenship',
  citizenships: 'Citizenships',
  gpa: 'GPA',
  gradingScale: 'Grading Scale',
  grade: 'Grade',
  classRank: 'Class Rank',
  graduationYear: 'Graduation Year',
  academicYear: 'Academic Year',
  satScore: 'SAT Score',
  actScore: 'ACT Score',
  ieltsScore: 'IELTS Score',
  toeflScore: 'TOEFL Score',
  score: 'Score',
  maxScore: 'Maximum Score',
  progressPercent: 'Progress',
  weight: 'Weight',
  priority: 'Priority',
  status: 'Status',
  studentStatus: 'Student Status',
  readinessStatus: 'Readiness Status',
  verificationStatus: 'Verification Status',
  resultStatus: 'Result Status',
  severity: 'Severity',
  role: 'Role',
  category: 'Category',
  subcategory: 'Subcategory',
  type: 'Type',
  documentType: 'Document Type',
  assignmentType: 'Assignment Type',
  applicationType: 'Application Type',
  requestType: 'Request Type',
  resourceType: 'Resource Type',
  universityType: 'University Type',
  degreeLevel: 'Degree Level',
  educationLevel: 'Education Level',
  major: 'Major',
  intendedMajors: 'Intended Majors',
  intendedProgramName: 'Intended Program',
  specialization: 'Specialization',
  organization: 'Organization',
  bio: 'Bio',
  body: 'Message',
  message: 'Message',
  content: 'Content',
  textContent: 'Text Content',
  prompt: 'Prompt',
  explanation: 'Explanation',
  impact: 'Impact',
  nextAction: 'Next Action',
  academicSummary: 'Academic Summary',
  admissionRequirements: 'Admission Requirements',
  tuitionInfo: 'Tuition Info',
  financialAidInfo: 'Financial Aid Info',
  englishProficiencyReq: 'English Proficiency Requirements',
  standardizedTestPolicy: 'Standardized Test Policy',
  fileName: 'File Name',
  originalFileName: 'File Name',
  fileSizeBytes: 'File Size',
  mimeType: 'File Type',
  studentId: 'Student',
  targetStudentId: 'Student',
  curatorId: 'Curator',
  primaryCuratorId: 'Primary Curator',
  mentorId: 'Mentor',
  universityId: 'University',
  programId: 'Program',
  admissionCycleId: 'Admission Cycle',
  applicationId: 'Application',
  assignmentId: 'Assignment',
  documentId: 'Document',
  goalId: 'Goal',
  milestoneId: 'Milestone',
  meetingId: 'Meeting',
  groupId: 'Group',
  mainGroupId: 'Main Group',
  subgroupId: 'Subgroup',
  slotId: 'Time Slot',
  moduleId: 'Module',
  lessonId: 'Lesson',
  categoryId: 'Category',
  templateId: 'Template',
  page: 'Page',
  limit: 'Page Size',
  capacity: 'Capacity',
  maxAttempts: 'Maximum Attempts',
  passingScorePercent: 'Passing Score',
  estimatedMinutes: 'Estimated Duration',
  hoursPerWeek: 'Hours per Week',
  weeksPerYear: 'Weeks per Year',
  year: 'Year',
  month: 'Month',
};

function formatCount(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  return num.toLocaleString('en-US');
}

export function humanizeFieldName(rawField: string): string {
  const clean = rawField.trim();
  if (!clean) return 'Field';

  const parts = clean
    .split('.')
    .filter((segment) => segment && !/^\d+$/.test(segment));
  const leaf = parts[parts.length - 1] || clean;

  if (FIELD_LABELS[leaf]) {
    return FIELD_LABELS[leaf];
  }

  const spaced = leaf
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\bId$/i, '')
    .trim();

  if (!spaced) return 'Field';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function humanizeValidationMessage(raw: string): string {
  const msg = raw.trim();
  if (!msg) return 'Please check the entered data and try again.';

  // Strip NestJS "each value in " prefix so standard rules match cleanly
  const eachPrefix = msg.match(/^each value in ([a-zA-Z0-9_.]+)\s+(.+)$/);
  if (eachPrefix) {
    const label = humanizeFieldName(eachPrefix[1]);
    return humanizeValidationRule(label, eachPrefix[2]);
  }

  // Whitelist / forbidNonWhitelisted error
  const whitelistMatch = msg.match(/^property ([a-zA-Z0-9_.]+) should not exist$/);
  if (whitelistMatch) {
    const label = humanizeFieldName(whitelistMatch[1]);
    return `Unsupported field "${label}" was included in the request.`;
  }

  // Standard class-validator "<field> <rule>" format
  const fieldRuleMatch = msg.match(
    /^([a-zA-Z0-9_.]+)\s+((?:must|should)\b.+)$/,
  );
  if (fieldRuleMatch) {
    const rawField = fieldRuleMatch[1];
    const rule = fieldRuleMatch[2];
    // Only rewrite if the leading token looks like a property name (not a regular English sentence like "User must...")
    const looksLikeProperty =
      FIELD_LABELS[rawField.split('.').pop() || rawField] !== undefined ||
      /[a-z][A-Z]/.test(rawField) ||
      rawField.includes('_') ||
      rawField.includes('.') ||
      /^[a-z]/.test(rawField);
    if (looksLikeProperty) {
      const label = humanizeFieldName(rawField);
      return humanizeValidationRule(label, rule);
    }
  }

  return msg;
}

function humanizeValidationRule(label: string, rule: string): string {
  let match: RegExpMatchArray | null;

  match = rule.match(/^must be shorter than or equal to (\d+) characters?$/i);
  if (match) {
    return `${label} must be at most ${formatCount(match[1])} characters.`;
  }

  match = rule.match(/^must be longer than or equal to (\d+) characters?$/i);
  if (match) {
    return `${label} must be at least ${formatCount(match[1])} characters.`;
  }

  if (/^should not be empty$/i.test(rule)) {
    return `${label} is required.`;
  }

  if (/^must be an email$/i.test(rule)) {
    return 'Please enter a valid email address.';
  }

  if (
    /^must be a valid HTTP or HTTPS URL/i.test(rule) ||
    /^must be a URL address$/i.test(rule)
  ) {
    return `${label} must be a valid link starting with http:// or https://.`;
  }

  if (/^must be a valid ISO 8601 date string$/i.test(rule)) {
    return `${label} must be a valid date.`;
  }

  if (/^must be a UUID$/i.test(rule)) {
    return `Please select a valid ${label.toLowerCase()}.`;
  }

  match = rule.match(/^must not be greater than (-?\d+(?:\.\d+)?)$/i);
  if (match) {
    return `${label} must be no greater than ${formatCount(match[1])}.`;
  }

  match = rule.match(/^must not be less than (-?\d+(?:\.\d+)?)$/i);
  if (match) {
    return `${label} must be at least ${formatCount(match[1])}.`;
  }

  if (/^must be an integer number$/i.test(rule)) {
    return `${label} must be a whole number.`;
  }

  if (/^must be a number/i.test(rule)) {
    return `${label} must be a valid number.`;
  }

  if (/^must be a boolean value$/i.test(rule)) {
    return `${label} must be either enabled or disabled.`;
  }

  if (/^must be a string$/i.test(rule)) {
    return `${label} must be text.`;
  }

  if (/^must be an array$/i.test(rule)) {
    return `${label} must be a list of items.`;
  }

  match = rule.match(/^must contain at least (\d+) elements?$/i);
  if (match) {
    const count = Number(match[1]);
    return `${label} must include at least ${formatCount(match[1])} ${count === 1 ? 'item' : 'items'}.`;
  }

  match = rule.match(/^must contain no more than (\d+) elements?$/i);
  if (match) {
    const count = Number(match[1]);
    return `${label} can include at most ${formatCount(match[1])} ${count === 1 ? 'item' : 'items'}.`;
  }

  if (/^must be one of the following values:/i.test(rule)) {
    return `Please select a valid value for ${label}.`;
  }

  if (/^must match .+ regular expression$/i.test(rule)) {
    return `${label} has an invalid format.`;
  }

  if (/^should not be null or undefined$/i.test(rule)) {
    return `${label} is required.`;
  }

  const normalizedRule = rule.endsWith('.') ? rule : `${rule}.`;
  return `${label} ${normalizedRule}`;
}

export function getDefaultFriendlyMessageForStatus(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'Please check the entered data and try again.';
    case HttpStatus.UNAUTHORIZED:
      return 'Your session has expired. Please sign in again.';
    case HttpStatus.FORBIDDEN:
      return 'You do not have permission to perform this action.';
    case HttpStatus.NOT_FOUND:
      return 'The requested item was not found.';
    case HttpStatus.METHOD_NOT_ALLOWED:
      return 'This action is not supported.';
    case HttpStatus.CONFLICT:
      return 'This action conflicts with existing data. Please refresh and try again.';
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return 'The submitted data is too large. Please shorten the text or reduce the file size and try again.';
    case HttpStatus.UNSUPPORTED_MEDIA_TYPE:
      return 'This file format is not supported.';
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return 'Some of the submitted data could not be processed. Please review the form and try again.';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'Too many requests. Please wait a moment and try again.';
    case HttpStatus.SERVICE_UNAVAILABLE:
    case HttpStatus.BAD_GATEWAY:
    case HttpStatus.GATEWAY_TIMEOUT:
      return 'The service is temporarily unavailable. Please try again in a moment.';
    default:
      return status >= 500
        ? 'Something went wrong on the server. Please try again later.'
        : 'Unable to complete your request. Please try again.';
  }
}

const GENERIC_TECHNICAL_EXACT = new Set([
  'internal server error',
  'forbidden resource',
  'forbidden',
  'unauthorized',
  'bad request',
  'not found',
  'conflict',
  'unprocessable entity',
  'payload too large',
  'too many requests',
  'service unavailable',
  'bad gateway',
  'gateway timeout',
  'request entity too large',
]);

const TECHNICAL_MESSAGE_PATTERNS: RegExp[] = [
  /^cannot\s+(get|post|put|patch|delete|head|options)\s+\//i,
  /\b(typeerror|referenceerror|syntaxerror|rangeerror|urierror)\b/i,
  /\b(prismaclient|invalid `prisma\.|sqlstate|postgres|pg_catalog)\b/i,
  /\b(econnrefused|etimedout|enotfound|econnreset|epipe|eacces)\b/i,
  /\bunexpected token\b|\bjson at position\b|\binvalid json\b/i,
  /\bcannot read propert(?:y|ies) of\b|\bis not a function\b/i,
  /\n\s+at\s+/,
  /^\s*<!doctype\s+html/i,
  /^\s*<html[\s>]/i,
];

export function isTechnicalMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return true;
  if (GENERIC_TECHNICAL_EXACT.has(trimmed.toLowerCase())) {
    return true;
  }
  return TECHNICAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function sanitizeHttpErrorMessage(
  status: number,
  rawMessage: string | string[] | undefined | null,
  isValidation = false,
): string | string[] {
  if (Array.isArray(rawMessage)) {
    const cleaned = Array.from(
      new Set(
        rawMessage
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
          .map((item) =>
            isValidation
              ? humanizeValidationMessage(item)
              : isTechnicalMessage(item)
                ? getDefaultFriendlyMessageForStatus(status)
                : humanizeValidationMessage(item),
          ),
      ),
    );
    if (cleaned.length === 0) {
      return getDefaultFriendlyMessageForStatus(status);
    }
    return cleaned.length === 1 ? cleaned[0] : cleaned;
  }

  if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
    return getDefaultFriendlyMessageForStatus(status);
  }

  const trimmed = rawMessage.trim();

  if (status >= 500 || isTechnicalMessage(trimmed)) {
    return getDefaultFriendlyMessageForStatus(status);
  }

  if (isValidation || status === HttpStatus.BAD_REQUEST) {
    return humanizeValidationMessage(trimmed);
  }

  return trimmed;
}
