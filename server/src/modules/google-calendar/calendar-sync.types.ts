import { CalendarSyncEntityType, UserRole } from '@prisma/client';

export const PERSONAL_SYNC_CATEGORIES = [
  'assignments',
  'personalTasks',
  'studentRequests',
  'meetingFollowUps',
  'meetings',
  'exams',
  'applications',
  'documents',
  'goalsMilestones',
] as const;

export const STUDENT_ACADEMIC_SYNC_CATEGORIES = [
  'studentAssignments',
  'studentDeadlines',
  'studentExams',
  'studentApplications',
  'studentGoalsMilestones',
] as const;

export const CALENDAR_SYNC_CATEGORIES = [
  ...PERSONAL_SYNC_CATEGORIES,
  ...STUDENT_ACADEMIC_SYNC_CATEGORIES,
] as const;

export type CalendarSyncCategory = (typeof CALENDAR_SYNC_CATEGORIES)[number];

export type EnabledCategoriesMap = Record<CalendarSyncCategory, boolean>;

export const STUDENT_SYNC_SCOPES = [
  'NONE',
  'ALL_AUTHORIZED',
  'SELECTED',
] as const;
export type StudentSyncScope = (typeof STUDENT_SYNC_SCOPES)[number];

export interface StudentSyncConfig {
  scope: StudentSyncScope;
  selectedStudentIds: string[];
}

export const ALLOWED_REMINDER_METHODS = ['popup', 'email'] as const;
export type GoogleReminderMethod = (typeof ALLOWED_REMINDER_METHODS)[number];

export interface CalendarReminderOverride {
  method: GoogleReminderMethod;
  /** Minutes before event start (Google Calendar API range: 0..40320, i.e. up to 4 weeks) */
  minutes: number;
}

export type ReminderPreferencesMap = Partial<
  Record<CalendarSyncCategory, CalendarReminderOverride[]>
>;

export const MAX_GOOGLE_REMINDERS = 5;
export const MAX_GOOGLE_REMINDER_MINUTES = 40_320; // 4 weeks (Google Calendar API limit)

/**
 * Valid Google Calendar v3 event colorId values ("1".."11") for clear visual differentiation:
 * - "9" (Blueberry): Personal staff tasks, student requests, meeting follow-ups
 * - "6" (Tangerine / Orange): Student deadlines, homework, assignments, goals & milestones
 * - "3" (Grape / Purple): Meetings
 * - "11" (Tomato / Red): Exams
 * - "10" (Basil / Green-Teal): Application deadlines
 */
export const GOOGLE_CALENDAR_COLOR_BY_CATEGORY: Record<
  CalendarSyncCategory,
  string
> = {
  assignments: '6',
  personalTasks: '9',
  studentRequests: '9',
  meetingFollowUps: '9',
  meetings: '3',
  exams: '11',
  applications: '10',
  documents: '6',
  goalsMilestones: '6',
  studentAssignments: '6',
  studentDeadlines: '6',
  studentExams: '11',
  studentApplications: '10',
  studentGoalsMilestones: '6',
};

export const DEFAULT_REMINDER_PREFERENCES: Record<
  CalendarSyncCategory,
  CalendarReminderOverride[]
> = {
  assignments: [
    { method: 'popup', minutes: 1440 }, // 24 hours before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  personalTasks: [
    { method: 'popup', minutes: 1440 }, // 1 day before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  studentRequests: [
    { method: 'popup', minutes: 1440 }, // 1 day before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  meetingFollowUps: [
    { method: 'popup', minutes: 1440 }, // 1 day before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  meetings: [
    { method: 'popup', minutes: 30 }, // 30 minutes before
    { method: 'popup', minutes: 10 }, // 10 minutes before
  ],
  exams: [
    { method: 'popup', minutes: 1440 }, // 1 day before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  applications: [
    { method: 'popup', minutes: 4320 }, // 3 days before
    { method: 'popup', minutes: 1440 }, // 1 day before
  ],
  documents: [
    { method: 'popup', minutes: 1440 }, // 1 day before
  ],
  goalsMilestones: [
    { method: 'popup', minutes: 1440 }, // 1 day before
  ],
  // Staff — Authorized Student Academic Events
  studentAssignments: [
    { method: 'popup', minutes: 1440 }, // 24 hours before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  studentDeadlines: [
    { method: 'popup', minutes: 1440 }, // 24 hours before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  studentExams: [
    { method: 'popup', minutes: 1440 }, // 24 hours before
    { method: 'popup', minutes: 60 }, // 1 hour before
  ],
  studentApplications: [
    { method: 'popup', minutes: 4320 }, // 3 days before
    { method: 'popup', minutes: 1440 }, // 24 hours before
  ],
  studentGoalsMilestones: [
    { method: 'popup', minutes: 1440 }, // 24 hours before
  ],
};

/**
 * Role-specific allowed sync categories:
 * - STUDENT: personal academic events & meetings only (never staff or other students).
 * - CURATOR / MENTOR: personal staff work + authorized student academic events.
 * - ADMIN: personal tasks/meetings + opt-in student academic events controlled by studentSyncConfig.
 */
export function getAllowedCategoriesForRole(
  role: UserRole,
): CalendarSyncCategory[] {
  if (role === UserRole.STUDENT) {
    return [
      'assignments',
      'meetings',
      'meetingFollowUps',
      'exams',
      'applications',
      'documents',
      'goalsMilestones',
    ];
  }
  if (role === UserRole.CURATOR || role === UserRole.MENTOR) {
    return [
      'meetings',
      'personalTasks',
      'studentRequests',
      'meetingFollowUps',
      'studentAssignments',
      'studentDeadlines',
      'studentExams',
      'studentApplications',
      'studentGoalsMilestones',
    ];
  }
  // ADMIN: personal tasks/meetings enabled by default; student academic categories available as opt-in
  return [
    'meetings',
    'personalTasks',
    'meetingFollowUps',
    'studentAssignments',
    'studentDeadlines',
    'studentExams',
    'studentApplications',
    'studentGoalsMilestones',
  ];
}

export function buildDefaultStudentSyncConfig(
  role: UserRole,
): StudentSyncConfig {
  if (role === UserRole.CURATOR || role === UserRole.MENTOR) {
    return { scope: 'ALL_AUTHORIZED', selectedStudentIds: [] };
  }
  // STUDENT (not applicable) and ADMIN (must explicitly opt in to avoid flooding Admin's calendar)
  return { scope: 'NONE', selectedStudentIds: [] };
}

export function mergeStudentSyncConfig(
  role: UserRole,
  stored: unknown,
): StudentSyncConfig {
  const defaults = buildDefaultStudentSyncConfig(role);
  if (role === UserRole.STUDENT) {
    return { scope: 'NONE', selectedStudentIds: [] };
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return defaults;
  }
  const raw = stored as Record<string, unknown>;
  const scopeCandidate = String(raw.scope || '').toUpperCase();
  const scope: StudentSyncScope =
    scopeCandidate === 'NONE' ||
    scopeCandidate === 'ALL_AUTHORIZED' ||
    scopeCandidate === 'SELECTED'
      ? scopeCandidate
      : defaults.scope;

  const selectedStudentIds = Array.isArray(raw.selectedStudentIds)
    ? Array.from(
        new Set(
          raw.selectedStudentIds
            .map((id) => String(id || '').trim())
            .filter(Boolean),
        ),
      )
    : [];

  return { scope, selectedStudentIds };
}

export function buildDefaultEnabledCategories(
  role: UserRole,
): EnabledCategoriesMap {
  const allowed = new Set(getAllowedCategoriesForRole(role));
  const isAdmin = role === UserRole.ADMIN;
  return {
    assignments: allowed.has('assignments'),
    personalTasks: allowed.has('personalTasks'),
    studentRequests: allowed.has('studentRequests'),
    meetingFollowUps: allowed.has('meetingFollowUps'),
    meetings: allowed.has('meetings'),
    exams: allowed.has('exams'),
    applications: allowed.has('applications'),
    documents: allowed.has('documents'),
    goalsMilestones: allowed.has('goalsMilestones'),
    // Curators & Mentors default to ON for their authorized students; Admin defaults to OFF until opted in
    studentAssignments: allowed.has('studentAssignments') && !isAdmin,
    studentDeadlines: allowed.has('studentDeadlines') && !isAdmin,
    studentExams: allowed.has('studentExams') && !isAdmin,
    studentApplications: allowed.has('studentApplications') && !isAdmin,
    studentGoalsMilestones: allowed.has('studentGoalsMilestones') && !isAdmin,
  };
}

export function mergeEnabledCategories(
  role: UserRole,
  stored: unknown,
): EnabledCategoriesMap {
  const defaults = buildDefaultEnabledCategories(role);
  const allowed = new Set(getAllowedCategoriesForRole(role));
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return defaults;
  }
  const raw = stored as Record<string, unknown>;
  const result: EnabledCategoriesMap = { ...defaults };
  for (const cat of CALENDAR_SYNC_CATEGORIES) {
    if (!allowed.has(cat)) {
      result[cat] = false;
    } else if (typeof raw[cat] === 'boolean') {
      result[cat] = raw[cat] as boolean;
    }
  }
  return result;
}

export interface SyncCandidateEvent {
  entityType: CalendarSyncEntityType;
  entityId: string;
  eventPurpose: string;
  category: CalendarSyncCategory;
  active: boolean;
  summary: string;
  description: string;
  /** True for date-only deadlines/exams (uses Google Calendar all-day `date` with exclusive end date) */
  allDay: boolean;
  /** ISO 8601 timestamp for timed events, OR YYYY-MM-DD for all-day events */
  startValue: string;
  /** ISO 8601 timestamp for timed events, OR exclusive YYYY-MM-DD (start + 1 day) for all-day events */
  endValue: string;
  /** Exact UTC timestamp used to determine if event is in the past (to suppress stale reminders) */
  effectiveStartAt: Date;
  timezone: string;
  location?: string | null;
  visibility?: 'private' | 'default';
  /** Valid Google Calendar v3 event colorId ("1".."11") */
  colorId?: string;
}

export interface CalendarSyncUserContext {
  userId: string;
  role: UserRole;
  timezone: string;
  fullName: string;
  studentProfileId: string | null;
  curatorProfileId: string | null;
  mentorProfileId: string | null;
  /** Server-resolved authorized student IDs eligible for staff student academic sync */
  authorizedStudentIds: string[];
  frontendOrigin: string;
  windowStart: Date;
  windowEnd: Date;
}
