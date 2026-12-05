export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
  templateName?: string;
  activationUrl?: string;
}

export interface SendMailResult {
  provider: string;
  messageId: string;
  accepted: boolean;
}

export const MAIL_PROVIDER_TOKEN = Symbol('MAIL_PROVIDER_TOKEN');

export interface MailProvider {
  readonly providerName: string;
  sendMail(options: SendMailOptions): Promise<SendMailResult>;
}
