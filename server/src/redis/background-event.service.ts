import { Injectable, Logger } from '@nestjs/common';
import { BackgroundEventStatus } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface IdempotentJobOptions {
  idempotencyKey: string;
  queueName: string;
  jobName: string;
  jobId?: string;
  payload?: unknown;
}

/**
 * Ensures background jobs and asynchronous event handlers execute at most once
 * for a given idempotencyKey, preventing duplicate notifications or escalations.
 */
@Injectable()
export class BackgroundEventService {
  private readonly logger = new Logger(BackgroundEventService.name);

  constructor(private readonly prisma: PrismaService) {}

  async runOnce<T>(
    options: IdempotentJobOptions,
    handler: () => Promise<T>,
  ): Promise<{ skipped: boolean; result?: T }> {
    const payloadHash =
      options.payload !== undefined
        ? createHash('sha256').update(JSON.stringify(options.payload)).digest('hex')
        : null;

    let claimed = false;
    try {
      // Atomically claim a brand-new event via INSERT ... ON CONFLICT DO NOTHING
      // so expected duplicate keys never raise PostgreSQL / Prisma P2002 errors.
      const created = await this.prisma.processedBackgroundEvent.createMany({
        data: [
          {
            idempotencyKey: options.idempotencyKey,
            queueName: options.queueName,
            jobName: options.jobName,
            jobId: options.jobId ?? null,
            status: BackgroundEventStatus.PROCESSING,
            payloadHash,
          },
        ],
        skipDuplicates: true,
      });

      if (created.count > 0) {
        claimed = true;
      } else {
        // Allow safe atomic retry ONLY if the previous attempt ended in FAILED status
        const retried = await this.prisma.processedBackgroundEvent.updateMany({
          where: {
            idempotencyKey: options.idempotencyKey,
            status: BackgroundEventStatus.FAILED,
          },
          data: {
            queueName: options.queueName,
            jobName: options.jobName,
            ...(options.jobId !== undefined ? { jobId: options.jobId } : {}),
            status: BackgroundEventStatus.PROCESSING,
            errorMessage: null,
            payloadHash,
          },
        });
        claimed = retried.count > 0;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to claim background event with key "${options.idempotencyKey}": ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }

    if (!claimed) {
      this.logger.debug(
        `Skipping duplicate background event with key "${options.idempotencyKey}"`,
      );
      return { skipped: true };
    }

    let result: T;
    try {
      result = await handler();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      try {
        await this.prisma.processedBackgroundEvent.update({
          where: { idempotencyKey: options.idempotencyKey },
          data: {
            status: BackgroundEventStatus.FAILED,
            errorMessage: message.slice(0, 1000),
          },
        });
      } catch (updateError) {
        const updateMessage =
          updateError instanceof Error ? updateError.message : String(updateError);
        this.logger.error(
          `Failed to mark background event "${options.idempotencyKey}" as FAILED: ${updateMessage}`,
          updateError instanceof Error ? updateError.stack : undefined,
        );
      }
      throw error;
    }

    try {
      await this.prisma.processedBackgroundEvent.update({
        where: { idempotencyKey: options.idempotencyKey },
        data: {
          status: BackgroundEventStatus.COMPLETED,
          processedAt: new Date(),
          errorMessage: null,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to mark background event "${options.idempotencyKey}" as COMPLETED: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }

    return { skipped: false, result };
  }
}
