import { Inject, Injectable } from '@nestjs/common';
import { isSafeHttpUrl } from '../common/validators/safe-url.validator';
import {
  MAIL_PROVIDER_TOKEN,
  MailProvider,
  SendMailOptions,
  SendMailResult,
} from './mail.interface';

@Injectable()
export class MailService {
  constructor(
    @Inject(MAIL_PROVIDER_TOKEN)
    private readonly provider: MailProvider,
  ) {}

  getProviderName(): string {
    return this.provider.providerName;
  }

  sendMail(options: SendMailOptions): Promise<SendMailResult> {
    return this.provider.sendMail(options);
  }

  sendNotificationEmail(payload: {
    to: string;
    recipientName: string;
    title: string;
    message: string;
    targetUrl?: string;
    eventType?: string;
  }): Promise<SendMailResult> {
    const safeTargetUrl =
      payload.targetUrl && isSafeHttpUrl(payload.targetUrl)
        ? payload.targetUrl.trim()
        : undefined;
    const subject = `[WISE] ${payload.title}`;
    const text = [
      `Hello ${payload.recipientName},`,
      '',
      payload.title,
      payload.message,
      ...(safeTargetUrl ? ['', `Open in WISE: ${safeTargetUrl}`] : []),
      '',
      '— WISE Admissions Platform',
    ].join('\n');

    const html = `
      <p>Hello ${this.escapeHtml(payload.recipientName)},</p>
      <h3>${this.escapeHtml(payload.title)}</h3>
      <p>${this.escapeHtml(payload.message)}</p>
      ${
        safeTargetUrl
          ? `<p><a href="${this.escapeHtml(safeTargetUrl)}">Open in WISE Platform</a></p>`
          : ''
      }
      <p style="color:#64748b;font-size:12px;">WISE Admissions Platform</p>
    `.trim();

    return this.provider.sendMail({
      to: payload.to,
      subject,
      text,
      html,
      templateName: payload.eventType
        ? `notification-${payload.eventType.toLowerCase()}`
        : 'notification-generic',
    });
  }

  private escapeHtml(input: string): string {
    return input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
