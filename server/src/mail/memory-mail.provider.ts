import { Injectable, Logger } from '@nestjs/common';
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

export interface StoredEmailFilter {
  to?: string;
  templateName?: string;
  limit?: number;
}

const MAX_STORED_EMAILS = 200;

/**
 * In-memory mail provider for local development and automated tests.
 * Captures dispatched emails in memory for inspection
 * via development-only tooling. NEVER logs raw tokens, token hashes,
 * or email bodies.
 */
@Injectable()
export class InMemoryMailProvider implements MailProvider {
  readonly providerName = 'memory';
  private readonly logger = new Logger(InMemoryMailProvider.name);
  private readonly outbox: StoredEmail[] = [];

  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    const messageId = `memory-${randomUUID()}`;

    const record: StoredEmail = {
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      templateName: options.templateName,
      messageId,
      sentAt: new Date(),
    };

    this.outbox.push(record);
    if (this.outbox.length > MAX_STORED_EMAILS) {
      this.outbox.splice(0, this.outbox.length - MAX_STORED_EMAILS);
    }

    // Log delivery metadata only — NEVER log raw tokens, token hashes, or bodies.
    this.logger.log(
      `[Mail:memory] Captured email id=${messageId} to="${options.to}" template="${options.templateName ?? 'generic'}" subject="${options.subject}"`,
    );

    return {
      provider: this.providerName,
      messageId,
      accepted: true,
    };
  }

  getSentEmails(): StoredEmail[] {
    return this.outbox.map((entry) => ({ ...entry }));
  }

  listEmails(filter: StoredEmailFilter = {}): StoredEmail[] {
    const normalizedTo = filter.to?.trim().toLowerCase();
    const normalizedTemplate = filter.templateName?.trim().toLowerCase();

    const filtered = this.outbox
      .filter((entry) => {
        if (normalizedTo && entry.to.trim().toLowerCase() !== normalizedTo) {
          return false;
        }
        if (
          normalizedTemplate &&
          (entry.templateName ?? '').trim().toLowerCase() !== normalizedTemplate
        ) {
          return false;
        }
        return true;
      })
      .slice()
      .reverse()
      .map((entry) => ({ ...entry }));

    if (filter.limit !== undefined && filter.limit > 0) {
      return filtered.slice(0, filter.limit);
    }

    return filtered;
  }

  getLatestEmail(
    filter: Omit<StoredEmailFilter, 'limit'> = {},
  ): StoredEmail | undefined {
    return this.listEmails({ ...filter, limit: 1 })[0];
  }

  getLastEmailTo(email: string, templateName?: string): StoredEmail | undefined {
    return this.getLatestEmail({ to: email, templateName });
  }

  clear(): void {
    this.outbox.length = 0;
  }
}

export { InMemoryMailProvider as MemoryMailProvider };
