export const WISE_QUEUES = {
  NOTIFICATIONS: 'wise-notifications',
  DEADLINE_REMINDERS: 'wise-deadline-reminders',
  OVERDUE_ESCALATION: 'wise-overdue-escalation',
  REPORTS: 'wise-reports',
  CALENDAR_SYNC: 'wise-calendar-sync',
} as const;

export type WiseQueueName = (typeof WISE_QUEUES)[keyof typeof WISE_QUEUES];
