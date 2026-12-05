import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  MailProvider,
  SendMailOptions,
  SendMailResult,
} from './mail.interface';

/**
 * Local development mail provider.
 * Logs delivery metadata only — NEVER logs raw tokens, links, or passwords.
 */
@Injectable()
export class ConsoleMailProvider implements MailProvider {
  readonly providerName = 'console';
  private readonly logger = new Logger(ConsoleMailProvider.name);

  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    const messageId = `console-${randomUUID()}`;
    this.logger.log(
      `[Mail:console] Queued email id=${messageId} to="${options.to}" template="${options.templateName ?? 'generic'}" subject="${options.subject}"`,
    );
    return {
      provider: this.providerName,
      messageId,
      accepted: true,
    };
  }
}
