import { Injectable, Logger } from '@nestjs/common';
import { BackgroundEventStatus, Prisma } from '@prisma/client';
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

    try {
      await this.prisma.processedBackgroundEvent.create({
        data: {
          idempotencyKey: options.idempotencyKey,
          queueName: options.queueName,
          jobName: options.jobName,
          jobId: options.jobId,
          status: BackgroundEventStatus.PROCESSING,
          payloadHash,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Allow safe retry ONLY if the previous attempt ended in FAILED status
        const retried = await this.prisma.processedBackgroundEvent.updateMany({
          where: {
            idempotencyKey: options.idempotencyKey,
            status: BackgroundEventStatus.FAILED,
          },
          data: {
            status: BackgroundEventStatus.PROCESSING,
            errorMessage: null,
            payloadHash,
          },
        });
        if (retried.count === 0) {
          this.logger.debug(
            `Skipping duplicate background event with key "${options.idempotencyKey}"`,
          );
          return { skipped: true };
        }
      } else {
        throw error;
      }
    }

    try {
      const result = await handler();
      await this.prisma.processedBackgroundEvent.update({
        where: { idempotencyKey: options.idempotencyKey },
        data: {
          status: BackgroundEventStatus.COMPLETED,
          processedAt: new Date(),
        },
      });
      return { skipped: false, result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.processedBackgroundEvent.update({
        where: { idempotencyKey: options.idempotencyKey },
        data: {
          status: BackgroundEventStatus.FAILED,
          errorMessage: message.slice(0, 1000),
        },
      });
      throw error;
    }
  }
}
