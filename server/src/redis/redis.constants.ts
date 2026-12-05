export const WISE_QUEUES = {
  NOTIFICATIONS: 'wise-notifications',
  DEADLINE_REMINDERS: 'wise-deadline-reminders',
  OVERDUE_ESCALATION: 'wise-overdue-escalation',
  REPORTS: 'wise-reports',
} as const;

export type WiseQueueName = (typeof WISE_QUEUES)[keyof typeof WISE_QUEUES];

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');
