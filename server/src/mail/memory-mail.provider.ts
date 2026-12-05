import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  MailProvider,
  SendMailOptions,
  SendMailResult,
} from './mail.interface';

export interface StoredEmail extends SendMailOptions {
  messageId: string;
  sentAt: Date;
}

/**
 * In-memory mail provider used in automated integration and E2E tests.
 */
@Injectable()
export class InMemoryMailProvider implements MailProvider {
  readonly providerName = 'memory';
  private readonly outbox: StoredEmail[] = [];

  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    const messageId = `memory-${randomUUID()}`;
    this.outbox.push({
      ...options,
      messageId,
      sentAt: new Date(),
    });
    return {
      provider: this.providerName,
      messageId,
      accepted: true,
    };
  }

  getSentEmails(): StoredEmail[] {
    return [...this.outbox];
  }

  getLastEmailTo(email: string): StoredEmail | undefined {
    const target = email.trim().toLowerCase();
    for (let i = this.outbox.length - 1; i >= 0; i -= 1) {
      if (this.outbox[i].to.toLowerCase() === target) {
        return this.outbox[i];
      }
    }
    return undefined;
  }

  clear(): void {
    this.outbox.length = 0;
  }
}
