import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import {
  MailProvider,
  SendMailOptions,
  SendMailResult,
} from './mail.interface';

@Injectable()
export class SmtpMailProvider implements MailProvider {
  readonly providerName = 'smtp';
  private readonly logger = new Logger(SmtpMailProvider.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly fromAddress: string;

  constructor(private readonly configService: ConfigService) {
    this.fromAddress = this.configService.get<string>(
      'MAIL_FROM',
      'WISE Admissions Platform <no-reply@wise.edu>',
    );

    const host = this.configService.get<string>('SMTP_HOST');
    const port = this.configService.get<number>('SMTP_PORT', 587);
    const secure = this.configService.get<boolean>('SMTP_SECURE', false);
    const user = this.configService.get<string>('SMTP_USER');
    const pass = this.configService.get<string>('SMTP_PASS');

    if (host && host.length > 0) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        disableFileAccess: true,
        disableUrlAccess: true,
        ...(user && pass ? { auth: { user, pass } } : {}),
      });
      this.logger.log(`Initialized SMTP mail provider (${host}:${port})`);
    } else {
      this.transporter = null;
      this.logger.warn(
        'SMTP mail provider selected but SMTP_HOST is not configured.',
      );
    }
  }

  private sanitizeHeaderValue(value: string): string {
    return value.replace(/[\r\n]+/g, ' ').trim();
  }

  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    if (!this.transporter) {
      throw new ServiceUnavailableException(
        'SMTP mail delivery is not configured in this environment.',
      );
    }

    const info = await this.transporter.sendMail({
      from: this.sanitizeHeaderValue(this.fromAddress),
      to: this.sanitizeHeaderValue(options.to),
      subject: this.sanitizeHeaderValue(options.subject),
      text: options.text,
      html: options.html,
    });

    return {
      provider: this.providerName,
      messageId: info.messageId,
      accepted: Array.isArray(info.accepted) && info.accepted.length > 0,
    };
  }
}
