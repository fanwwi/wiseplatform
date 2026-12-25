import { CalendarSyncEntityType, UserRole } from '@prisma/client';

export const CALENDAR_SYNC_CATEGORIES = [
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

export type CalendarSyncCategory = (typeof CALENDAR_SYNC_CATEGORIES)[number];

export type EnabledCategoriesMap = Record<CalendarSyncCategory, boolean>;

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
};

/**
 * Role-specific allowed sync categories so Students never see staff-only categories
 * and Curators/Mentors/Admins never sync unrelated student-only categories into their personal calendars.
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
    return ['meetings', 'personalTasks', 'studentRequests', 'meetingFollowUps'];
  }
  // ADMIN personal workspace only (NEVER exports global platform student/staff DB!)
  return ['meetings', 'personalTasks', 'meetingFollowUps'];
}

export function buildDefaultEnabledCategories(
  role: UserRole,
): EnabledCategoriesMap {
  const allowed = new Set(getAllowedCategoriesForRole(role));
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
}

export interface CalendarSyncUserContext {
  userId: string;
  role: UserRole;
  timezone: string;
  fullName: string;
  studentProfileId: string | null;
  curatorProfileId: string | null;
  mentorProfileId: string | null;
  frontendOrigin: string;
  windowStart: Date;
  windowEnd: Date;
}
