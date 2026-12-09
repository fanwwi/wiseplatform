import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MailProviderType,
  NodeEnvironment,
  validateEnvironment,
} from '../config/env.validation';
import { ConsoleMailProvider } from './console-mail.provider';
import { DevMailboxGuard } from './dev-mailbox.guard';
import { MailService } from './mail.service';
import { MemoryMailProvider } from './memory-mail.provider';

const BASE_ENV = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/wise_db',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('Local Development Mailbox & Security Guardrails', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('MemoryMailProvider & MailService', () => {
    it('captures notification emails without logging email bodies', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const debugSpy = jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);

      const memoryProvider = new MemoryMailProvider();
      const mailService = new MailService(memoryProvider);

      const secretBodyMarker = 'SensitiveDeadlineReminderBody_1234567890';

      const receipt = await mailService.sendNotificationEmail({
        to: 'new.student@wise.edu',
        recipientName: 'New Student',
        title: 'Upcoming Deadline',
        message: secretBodyMarker,
        eventType: 'DEADLINE_REMINDER',
      });

      expect(receipt.provider).toBe('memory');
      expect(receipt.accepted).toBe(true);
      expect(receipt.messageId).toMatch(/^memory-/);

      const latest = memoryProvider.getLatestEmail({
        to: 'NEW.STUDENT@WISE.EDU',
        templateName: 'notification-deadline_reminder',
      });
      expect(latest).toBeDefined();
      expect(latest!.to).toBe('new.student@wise.edu');
      expect(latest!.templateName).toBe('notification-deadline_reminder');
      expect(latest!.text).toContain(secretBodyMarker);
      expect(latest!.html).toContain(secretBodyMarker);

      const allLogged = [
        ...logSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
        ...debugSpy.mock.calls,
      ]
        .flat()
        .map(String)
        .join('\n');

      expect(allLogged).not.toContain(secretBodyMarker);
    });

    it('supports filtering and clearing stored emails', async () => {
      jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      const provider = new MemoryMailProvider();

      await provider.sendMail({
        to: 'one@wise.edu',
        subject: 'Notice 1',
        text: 'Hello one',
        html: '<p>Hello one</p>',
        templateName: 'notification-generic',
      });
      await provider.sendMail({
        to: 'two@wise.edu',
        subject: 'Notice 2',
        text: 'Hello two',
        html: '<p>Hello two</p>',
        templateName: 'notification-generic',
      });

      const list = provider.listEmails();
      expect(list).toHaveLength(2);
      // Newest first
      expect(list[0].to).toBe('two@wise.edu');
      expect(list[1].to).toBe('one@wise.edu');

      expect(provider.listEmails({ to: 'one@wise.edu' })).toHaveLength(1);
      expect(provider.listEmails({ limit: 1 })).toHaveLength(1);

      provider.clear();
      expect(provider.getSentEmails()).toHaveLength(0);
    });

    it('ConsoleMailProvider never logs email bodies', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      const consoleProvider = new ConsoleMailProvider();
      const mailService = new MailService(consoleProvider);

      const secretBody = 'ConsoleSecretBody_0987654321XYZ';

      await mailService.sendNotificationEmail({
        to: 'console.student@wise.edu',
        recipientName: 'Console Student',
        title: 'Feedback Posted',
        message: secretBody,
        eventType: 'FEEDBACK_POSTED',
      });

      const allLogged = logSpy.mock.calls.flat().map(String).join('\n');
      expect(allLogged).not.toContain(secretBody);
    });
  });

  describe('DevMailboxGuard', () => {
    const createGuard = (values: Record<string, unknown>) => {
      const configService = {
        get: (key: string, defaultValue?: unknown) =>
          key in values ? values[key] : defaultValue,
      } as unknown as ConfigService;
      return new DevMailboxGuard(configService);
    };

    it('allows access in development when MAIL_PROVIDER=memory and DEV_MAILBOX_ENABLED=true', () => {
      const guard = createGuard({
        NODE_ENV: NodeEnvironment.Development,
        MAIL_PROVIDER: MailProviderType.Memory,
        DEV_MAILBOX_ENABLED: true,
      });
      expect(guard.canActivate()).toBe(true);
    });

    it('allows access in test when MAIL_PROVIDER=memory and DEV_MAILBOX_ENABLED=true', () => {
      const guard = createGuard({
        NODE_ENV: NodeEnvironment.Test,
        MAIL_PROVIDER: MailProviderType.Memory,
        DEV_MAILBOX_ENABLED: true,
      });
      expect(guard.canActivate()).toBe(true);
    });

    it('strictly blocks access with 404 in production even if flags are set', () => {
      const guard = createGuard({
        NODE_ENV: NodeEnvironment.Production,
        MAIL_PROVIDER: MailProviderType.Memory,
        DEV_MAILBOX_ENABLED: true,
      });
      expect(() => guard.canActivate()).toThrow(NotFoundException);
    });

    it('blocks access with 404 when DEV_MAILBOX_ENABLED=false', () => {
      const guard = createGuard({
        NODE_ENV: NodeEnvironment.Development,
        MAIL_PROVIDER: MailProviderType.Memory,
        DEV_MAILBOX_ENABLED: false,
      });
      expect(() => guard.canActivate()).toThrow(NotFoundException);
    });

    it('blocks access with 404 when MAIL_PROVIDER is console or smtp', () => {
      const consoleGuard = createGuard({
        NODE_ENV: NodeEnvironment.Development,
        MAIL_PROVIDER: MailProviderType.Console,
        DEV_MAILBOX_ENABLED: true,
      });
      expect(() => consoleGuard.canActivate()).toThrow(NotFoundException);

      const smtpGuard = createGuard({
        NODE_ENV: NodeEnvironment.Development,
        MAIL_PROVIDER: MailProviderType.Smtp,
        DEV_MAILBOX_ENABLED: true,
      });
      expect(() => smtpGuard.canActivate()).toThrow(NotFoundException);
    });
  });

  describe('validateEnvironment production email guardrails', () => {
    it('allows memory mail provider and dev mailbox in development', () => {
      const validated = validateEnvironment({
        ...BASE_ENV,
        NODE_ENV: 'development',
        MAIL_PROVIDER: 'memory',
        DEV_MAILBOX_ENABLED: 'true',
      });
      expect(validated.MAIL_PROVIDER).toBe(MailProviderType.Memory);
      expect(validated.DEV_MAILBOX_ENABLED).toBe(true);
    });

    it('allows smtp in production when required secrets, HTTPS origin, and disabled dev mailbox/swagger are configured', () => {
      const validated = validateEnvironment({
        ...BASE_ENV,
        CREDENTIAL_VAULT_SECRET: 'c'.repeat(32),
        FRONTEND_ORIGIN: 'https://portal.wise.edu',
        NODE_ENV: 'production',
        MAIL_PROVIDER: 'smtp',
        SMTP_HOST: 'smtp.wise.edu',
        DEV_MAILBOX_ENABLED: 'false',
      });
      expect(validated.MAIL_PROVIDER).toBe(MailProviderType.Smtp);
      expect(validated.DEV_MAILBOX_ENABLED).toBe(false);
      expect(validated.SWAGGER_ENABLED).toBe(false);
      expect(validated.COOKIE_SECURE).toBe(true);
    });

    it('rejects production without CREDENTIAL_VAULT_SECRET or with coupled JWT secret', () => {
      expect(() =>
        validateEnvironment({
          ...BASE_ENV,
          FRONTEND_ORIGIN: 'https://portal.wise.edu',
          NODE_ENV: 'production',
          MAIL_PROVIDER: 'smtp',
          SMTP_HOST: 'smtp.wise.edu',
        }),
      ).toThrow(/CREDENTIAL_VAULT_SECRET/i);

      expect(() =>
        validateEnvironment({
          ...BASE_ENV,
          CREDENTIAL_VAULT_SECRET: BASE_ENV.JWT_ACCESS_SECRET,
          FRONTEND_ORIGIN: 'https://portal.wise.edu',
          NODE_ENV: 'production',
          MAIL_PROVIDER: 'smtp',
          SMTP_HOST: 'smtp.wise.edu',
        }),
      ).toThrow(/CREDENTIAL_VAULT_SECRET/i);
    });

    it('rejects SWAGGER_ENABLED=true in production without SWAGGER_PRODUCTION_OPT_IN', () => {
      expect(() =>
        validateEnvironment({
          ...BASE_ENV,
          CREDENTIAL_VAULT_SECRET: 'c'.repeat(32),
          FRONTEND_ORIGIN: 'https://portal.wise.edu',
          NODE_ENV: 'production',
          MAIL_PROVIDER: 'smtp',
          SMTP_HOST: 'smtp.wise.edu',
          SWAGGER_ENABLED: 'true',
        }),
      ).toThrow(/SWAGGER_ENABLED/i);
    });

    it('rejects MAIL_PROVIDER=memory in production', () => {
      expect(() =>
        validateEnvironment({
          ...BASE_ENV,
          NODE_ENV: 'production',
          MAIL_PROVIDER: 'memory',
          DEV_MAILBOX_ENABLED: 'false',
        }),
      ).toThrow(/MAIL_PROVIDER.*strictly disabled in production/i);
    });

    it('rejects DEV_MAILBOX_ENABLED=true in production', () => {
      expect(() =>
        validateEnvironment({
          ...BASE_ENV,
          NODE_ENV: 'production',
          MAIL_PROVIDER: 'smtp',
          DEV_MAILBOX_ENABLED: 'true',
        }),
      ).toThrow(/DEV_MAILBOX_ENABLED.*strictly disabled in production/i);
    });
  });
});
