import { ConfigService } from '@nestjs/config';
import {
  AssignmentStatus,
  BackgroundEventStatus,
  Prisma,
} from '@prisma/client';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { BackgroundEventService } from './background-event.service';

interface StoredEventRow {
  idempotencyKey: string;
  queueName: string;
  jobName: string;
  jobId: string | null;
  status: BackgroundEventStatus;
  payloadHash: string | null;
  processedAt: Date | null;
  errorMessage: string | null;
}

/**
 * In-memory atomic store that accurately simulates PostgreSQL's
 * INSERT ... ON CONFLICT DO NOTHING (createMany with skipDuplicates: true)
 * and row-locked conditional UPDATE (updateMany with where status = FAILED).
 */
function createAtomicEventPrismaMock() {
  const rows = new Map<string, StoredEventRow>();

  const processedBackgroundEvent = {
    create: jest.fn(() => {
      throw new Error(
        'processedBackgroundEvent.create() must not be called; use createMany({ skipDuplicates: true })',
      );
    }),
    createMany: jest.fn(async ({ data, skipDuplicates }: any) => {
      const items = Array.isArray(data) ? data : [data];
      let count = 0;
      for (const item of items) {
        if (rows.has(item.idempotencyKey)) {
          if (skipDuplicates) {
            continue;
          }
          throw new Prisma.PrismaClientKnownRequestError(
            'Unique constraint failed on the fields: (`idempotency_key`)',
            { code: 'P2002', clientVersion: '6.16.0' },
          );
        }
        rows.set(item.idempotencyKey, {
          idempotencyKey: item.idempotencyKey,
          queueName: item.queueName,
          jobName: item.jobName,
          jobId: item.jobId ?? null,
          status: item.status ?? BackgroundEventStatus.PROCESSING,
          payloadHash: item.payloadHash ?? null,
          processedAt: null,
          errorMessage: null,
        });
        count += 1;
      }
      return { count };
    }),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const existing = rows.get(where.idempotencyKey);
      if (!existing) return { count: 0 };
      if (where.status !== undefined && existing.status !== where.status) {
        return { count: 0 };
      }
      rows.set(where.idempotencyKey, {
        ...existing,
        ...data,
      });
      return { count: 1 };
    }),
    update: jest.fn(async ({ where, data }: any) => {
      const existing = rows.get(where.idempotencyKey);
      if (!existing) {
        throw new Prisma.PrismaClientKnownRequestError('Record not found', {
          code: 'P2025',
          clientVersion: '6.16.0',
        });
      }
      const updated: StoredEventRow = {
        ...existing,
        ...data,
      };
      rows.set(where.idempotencyKey, updated);
      return updated;
    }),
  };

  return { prisma: { processedBackgroundEvent }, rows };
}

describe('BackgroundEventService idempotency & concurrency', () => {
  it('processes a first-time event atomically and marks COMPLETED only after work finishes', async () => {
    const { prisma, rows } = createAtomicEventPrismaMock();
    const service = new BackgroundEventService(prisma as any);
    const debugSpy = jest.spyOn((service as any).logger, 'debug').mockImplementation();
    const errorSpy = jest.spyOn((service as any).logger, 'error').mockImplementation();

    let statusDuringHandler: BackgroundEventStatus | undefined;
    let processedAtDuringHandler: Date | null | undefined;

    const result = await service.runOnce(
      {
        idempotencyKey: 'deadline:dl-1:overdue:student:2026-12-17',
        queueName: 'wise-notifications',
        jobName: 'OVERDUE',
        payload: { recipientUserId: 'u-1', relatedEntityId: 'dl-1' },
      },
      async () => {
        const row = rows.get('deadline:dl-1:overdue:student:2026-12-17');
        statusDuringHandler = row?.status;
        processedAtDuringHandler = row?.processedAt;
        return { notificationId: 'notif-1' };
      },
    );

    expect(result).toEqual({
      skipped: false,
      result: { notificationId: 'notif-1' },
    });
    expect(statusDuringHandler).toBe(BackgroundEventStatus.PROCESSING);
    expect(processedAtDuringHandler).toBeNull();

    const finalRow = rows.get('deadline:dl-1:overdue:student:2026-12-17');
    expect(finalRow?.status).toBe(BackgroundEventStatus.COMPLETED);
    expect(finalRow?.processedAt).toBeInstanceOf(Date);
    expect(finalRow?.errorMessage).toBeNull();
    expect(finalRow?.payloadHash).toMatch(/^[a-f0-9]{64}$/);

    expect(prisma.processedBackgroundEvent.create).not.toHaveBeenCalled();
    expect(prisma.processedBackgroundEvent.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(debugSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('skips sequential duplicate events cleanly at DEBUG level without Prisma errors', async () => {
    const { prisma } = createAtomicEventPrismaMock();
    const service = new BackgroundEventService(prisma as any);
    const debugSpy = jest.spyOn((service as any).logger, 'debug').mockImplementation();
    const errorSpy = jest.spyOn((service as any).logger, 'error').mockImplementation();

    const handler = jest.fn().mockResolvedValue('done');
    const opts = {
      idempotencyKey: 'escalation:deadline:dl-42:2026-12-17',
      queueName: 'wise-overdue-escalation',
      jobName: 'OVERDUE_ESCALATION',
      payload: { deadlineId: 'dl-42' },
    };

    const first = await service.runOnce(opts, handler);
    const second = await service.runOnce(opts, handler);

    expect(first).toEqual({ skipped: false, result: 'done' });
    expect(second).toEqual({ skipped: true });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(prisma.processedBackgroundEvent.create).not.toHaveBeenCalled();
    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(debugSpy).toHaveBeenCalledWith(
      'Skipping duplicate background event with key "escalation:deadline:dl-42:2026-12-17"',
    );
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('allows only one of two concurrent workers to claim and execute the same key', async () => {
    const { prisma, rows } = createAtomicEventPrismaMock();
    const workerA = new BackgroundEventService(prisma as any);
    const workerB = new BackgroundEventService(prisma as any);

    const debugA = jest.spyOn((workerA as any).logger, 'debug').mockImplementation();
    const debugB = jest.spyOn((workerB as any).logger, 'debug').mockImplementation();
    const errorA = jest.spyOn((workerA as any).logger, 'error').mockImplementation();
    const errorB = jest.spyOn((workerB as any).logger, 'error').mockImplementation();

    let releaseHandler!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseHandler = resolve;
    });

    const executions: string[] = [];
    const opts = {
      idempotencyKey: 'deadline:dl-99:overdue:curator:cur-1:2026-12-17',
      queueName: 'wise-notifications',
      jobName: 'OVERDUE',
    };

    const pA = workerA.runOnce(opts, async () => {
      executions.push('workerA');
      await gate;
      return 'from-A';
    });

    const pB = workerB.runOnce(opts, async () => {
      executions.push('workerB');
      await gate;
      return 'from-B';
    });

    // Let both workers run their atomic claim steps while handler is still in flight
    await new Promise((r) => setImmediate(r));
    expect(rows.get(opts.idempotencyKey)?.status).toBe(
      BackgroundEventStatus.PROCESSING,
    );

    releaseHandler();
    const [resA, resB] = await Promise.all([pA, pB]);

    const skippedCount = [resA, resB].filter((r) => r.skipped).length;
    const executedCount = [resA, resB].filter((r) => !r.skipped).length;

    expect(executedCount).toBe(1);
    expect(skippedCount).toBe(1);
    expect(executions).toHaveLength(1);
    expect(rows.get(opts.idempotencyKey)?.status).toBe(
      BackgroundEventStatus.COMPLETED,
    );
    expect(debugA.mock.calls.length + debugB.mock.calls.length).toBe(1);
    expect(errorA).not.toHaveBeenCalled();
    expect(errorB).not.toHaveBeenCalled();
  });

  it('marks failed events as FAILED, preserves retryability, and handles concurrent retries safely', async () => {
    const { prisma, rows } = createAtomicEventPrismaMock();
    const service = new BackgroundEventService(prisma as any);
    const debugSpy = jest.spyOn((service as any).logger, 'debug').mockImplementation();
    const errorSpy = jest.spyOn((service as any).logger, 'error').mockImplementation();

    const opts = {
      idempotencyKey: 'deadline:dl-7:overdue:student:2026-12-17',
      queueName: 'wise-notifications',
      jobName: 'OVERDUE',
    };

    // First attempt fails
    await expect(
      service.runOnce(opts, async () => {
        throw new Error('Transient downstream timeout');
      }),
    ).rejects.toThrow('Transient downstream timeout');

    expect(rows.get(opts.idempotencyKey)?.status).toBe(
      BackgroundEventStatus.FAILED,
    );
    expect(rows.get(opts.idempotencyKey)?.errorMessage).toBe(
      'Transient downstream timeout',
    );
    expect(rows.get(opts.idempotencyKey)?.processedAt).toBeNull();

    // Two concurrent workers attempt to retry the FAILED event -> exactly one reclaims & runs
    let releaseRetry!: () => void;
    const retryGate = new Promise<void>((resolve) => {
      releaseRetry = resolve;
    });

    const retryHandler = jest.fn(async () => {
      await retryGate;
      return 'recovered';
    });

    const retry1 = service.runOnce(opts, retryHandler);
    const retry2 = service.runOnce(opts, retryHandler);

    await new Promise((r) => setImmediate(r));
    releaseRetry();

    const [r1, r2] = await Promise.all([retry1, retry2]);
    expect([r1, r2].filter((r) => !r.skipped)).toEqual([
      { skipped: false, result: 'recovered' },
    ]);
    expect([r1, r2].filter((r) => r.skipped)).toEqual([{ skipped: true }]);
    expect(retryHandler).toHaveBeenCalledTimes(1);
    expect(rows.get(opts.idempotencyKey)?.status).toBe(
      BackgroundEventStatus.COMPLETED,
    );
    expect(rows.get(opts.idempotencyKey)?.errorMessage).toBeNull();
    expect(rows.get(opts.idempotencyKey)?.processedAt).toBeInstanceOf(Date);
    expect(debugSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();

    // Subsequent duplicate after recovery is skipped
    const afterDone = await service.runOnce(opts, retryHandler);
    expect(afterDone).toEqual({ skipped: true });
    expect(retryHandler).toHaveBeenCalledTimes(1);
  });

  it('deduplicates notifications, emails, and overdue escalations across repeated reminder scans', async () => {
    const { prisma: eventPrisma, rows } = createAtomicEventPrismaMock();
    const backgroundEventService = new BackgroundEventService(eventPrisma as any);
    const debugSpy = jest
      .spyOn((backgroundEventService as any).logger, 'debug')
      .mockImplementation();
    const errorSpy = jest
      .spyOn((backgroundEventService as any).logger, 'error')
      .mockImplementation();

    const createdIssues: any[] = [];
    const createdNotifications: any[] = [];
    const sentEmails: any[] = [];

    const dueDate = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const dueDateKey = dueDate.toISOString().slice(0, 10);

    const prismaMock: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ acquired: true }]),
      systemSetting: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'default',
          autoDeadlineReminders: true,
          deadlineReminderDaysBefore: 3,
          escalateOverdueTasks: true,
        }),
      },
      deadline: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'dl-overdue-1',
            title: 'Submit Common App Essay',
            studentId: 'stu-1',
            assignmentId: 'assign-1',
            currentDueAt: dueDate,
            historicalOverdue: false,
            student: {
              id: 'stu-1',
              userId: 'user-student-1',
              user: { fullName: 'Amina Student', timezone: 'UTC' },
              curatorAssignments: [
                {
                  curatorId: 'cur-1',
                  curator: { userId: 'user-curator-1' },
                },
              ],
            },
            assignment: { id: 'assign-1', status: AssignmentStatus.IN_PROGRESS },
          },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      studentAssignment: {
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      studentIssue: {
        findFirst: jest.fn(async () => createdIssues[0] ?? null),
        create: jest.fn(async ({ data }: any) => {
          const issue = { id: `issue-${createdIssues.length + 1}`, ...data };
          createdIssues.push(issue);
          return issue;
        }),
      },
      meeting: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id === 'user-student-1') {
            return {
              id: 'user-student-1',
              email: 'student@wise.test',
              fullName: 'Amina Student',
              isActive: true,
              archivedAt: null,
              notificationPreference: null,
            };
          }
          if (where.id === 'user-curator-1') {
            return {
              id: 'user-curator-1',
              email: 'curator@wise.test',
              fullName: 'Dana Curator',
              isActive: true,
              archivedAt: null,
              notificationPreference: null,
            };
          }
          return null;
        }),
      },
      notification: {
        create: jest.fn(async ({ data }: any) => {
          const notif = { id: `notif-${createdNotifications.length + 1}`, ...data };
          createdNotifications.push(notif);
          return notif;
        }),
      },
    };

    const mailService: any = {
      getProviderName: jest.fn().mockReturnValue('smtp'),
      sendNotificationEmail: jest.fn(async (payload: any) => {
        sentEmails.push(payload);
      }),
    };

    const notificationsService = new NotificationsService(
      prismaMock,
      mailService,
      new ConfigService({ FRONTEND_ORIGIN: 'https://wise.example.com' }),
      backgroundEventService,
      {} as any,
    );

    // Run 1: processes escalation + student overdue + curator overdue
    const firstRun = await notificationsService.runDeadlineReminders();
    expect(firstRun.sentOverdue).toBe(1);
    expect(createdIssues).toHaveLength(1);
    expect(createdNotifications).toHaveLength(2);
    expect(sentEmails).toHaveLength(2);

    // Verify exact backward-compatible idempotency keys
    expect(rows.has(`escalation:deadline:dl-overdue-1:${dueDateKey}`)).toBe(true);
    expect(
      rows.has(`deadline:dl-overdue-1:overdue:student:${dueDateKey}`),
    ).toBe(true);
    expect(
      rows.has(`deadline:dl-overdue-1:overdue:curator:cur-1:${dueDateKey}`),
    ).toBe(true);

    // Run 2 (e.g. next 15-minute cron tick): all 3 keys skipped at DEBUG without errors
    const secondRun = await notificationsService.runDeadlineReminders();
    expect(secondRun.sentOverdue).toBe(0);
    expect(createdIssues).toHaveLength(1);
    expect(createdNotifications).toHaveLength(2);
    expect(sentEmails).toHaveLength(2);

    expect(eventPrisma.processedBackgroundEvent.create).not.toHaveBeenCalled();
    expect(debugSpy).toHaveBeenCalledTimes(3);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('logs and rethrows unexpected database errors instead of swallowing them', async () => {
    const dbDownError = new Prisma.PrismaClientKnownRequestError(
      'Can\'t reach database server',
      { code: 'P1001', clientVersion: '6.16.0' },
    );

    const createMany = jest.fn().mockRejectedValueOnce(dbDownError);
    const updateMany = jest.fn();
    const update = jest.fn();

    const service = new BackgroundEventService({
      processedBackgroundEvent: { createMany, updateMany, update },
    } as any);
    const debugSpy = jest.spyOn((service as any).logger, 'debug').mockImplementation();
    const errorSpy = jest.spyOn((service as any).logger, 'error').mockImplementation();

    const handler = jest.fn().mockResolvedValue('never');

    // Case 1: DB error during claim (createMany)
    await expect(
      service.runOnce(
        { idempotencyKey: 'evt:db-err:1', queueName: 'q', jobName: 'J' },
        handler,
      ),
    ).rejects.toThrow(dbDownError);

    expect(handler).not.toHaveBeenCalled();
    expect(debugSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);

    // Case 2: DB error during FAILED retry check (updateMany)
    const timeoutErr = new Error('Connection terminated unexpectedly');
    createMany.mockResolvedValueOnce({ count: 0 });
    updateMany.mockRejectedValueOnce(timeoutErr);

    await expect(
      service.runOnce(
        { idempotencyKey: 'evt:db-err:2', queueName: 'q', jobName: 'J' },
        handler,
      ),
    ).rejects.toThrow('Connection terminated unexpectedly');

    expect(handler).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(2);

    // Case 3: DB error when marking COMPLETED does NOT overwrite status to FAILED
    const commitErr = new Error('Disk full on write');
    createMany.mockResolvedValueOnce({ count: 1 });
    update.mockRejectedValueOnce(commitErr);
    handler.mockResolvedValueOnce('side-effect-done');

    await expect(
      service.runOnce(
        { idempotencyKey: 'evt:db-err:3', queueName: 'q', jobName: 'J' },
        handler,
      ),
    ).rejects.toThrow('Disk full on write');

    expect(handler).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: BackgroundEventStatus.COMPLETED,
        }),
      }),
    );
    expect(errorSpy).toHaveBeenCalledTimes(3);

    // Case 4: DB error when marking FAILED logs error and preserves original handler error
    createMany.mockResolvedValueOnce({ count: 1 });
    update.mockRejectedValueOnce(new Error('DB unreachable during FAILED update'));

    await expect(
      service.runOnce(
        { idempotencyKey: 'evt:db-err:4', queueName: 'q', jobName: 'J' },
        async () => {
          throw new Error('Original handler failure');
        },
      ),
    ).rejects.toThrow('Original handler failure');

    expect(errorSpy).toHaveBeenCalledTimes(4);
  });
});
