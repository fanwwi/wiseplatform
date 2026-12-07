import { Inject, Injectable } from '@nestjs/common';
import {
  MAIL_PROVIDER_TOKEN,
  MailProvider,
  SendMailOptions,
  SendMailResult,
} from './mail.interface';

export interface StudentInvitationEmailPayload {
  to: string;
  studentName: string;
  curatorName: string;
  activationUrl: string;
  expiresAt: Date;
}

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

  sendStudentInvitationEmail(
    payload: StudentInvitationEmailPayload,
  ): Promise<SendMailResult> {
    const expiresIso = payload.expiresAt.toISOString();
    const subject = 'Activate your WISE Admissions Platform account';

    const text = [
      `Hello ${payload.studentName},`,
      '',
      `You have been invited to join the WISE Admissions Platform.`,
      `Your Primary Curator is ${payload.curatorName}.`,
      '',
      `Activate your account and set your password using this secure link:`,
      payload.activationUrl,
      '',
      `This invitation link expires on ${expiresIso} (UTC) and can only be used once.`,
      '',
      `If you did not expect this invitation, you can safely ignore this email.`,
    ].join('\n');

    const html = `
      <p>Hello ${this.escapeHtml(payload.studentName)},</p>
      <p>You have been invited to join the <strong>WISE Admissions Platform</strong>.</p>
      <p>Your Primary Curator is <strong>${this.escapeHtml(payload.curatorName)}</strong>.</p>
      <p>
        <a href="${this.escapeHtml(payload.activationUrl)}">Activate your WISE account and set your password</a>
      </p>
      <p>This secure invitation expires on <strong>${this.escapeHtml(expiresIso)} (UTC)</strong> and can only be used once.</p>
    `.trim();

    return this.provider.sendMail({
      to: payload.to,
      subject,
      text,
      html,
      templateName: 'student-invitation',
      activationUrl: payload.activationUrl,
    });
  }

  sendNotificationEmail(payload: {
    to: string;
    recipientName: string;
    title: string;
    message: string;
    targetUrl?: string;
    eventType?: string;
  }): Promise<SendMailResult> {
    const subject = `[WISE] ${payload.title}`;
    const text = [
      `Hello ${payload.recipientName},`,
      '',
      payload.title,
      payload.message,
      ...(payload.targetUrl ? ['', `Open in WISE: ${payload.targetUrl}`] : []),
      '',
      '— WISE Admissions Platform',
    ].join('\n');

    const html = `
      <p>Hello ${this.escapeHtml(payload.recipientName)},</p>
      <h3>${this.escapeHtml(payload.title)}</h3>
      <p>${this.escapeHtml(payload.message)}</p>
      ${
        payload.targetUrl
          ? `<p><a href="${this.escapeHtml(payload.targetUrl)}">Open in WISE Platform</a></p>`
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
