import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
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
    it('captures student invitation email including activationUrl without logging tokens or hashes', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const debugSpy = jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);

      const memoryProvider = new MemoryMailProvider();
      const mailService = new MailService(memoryProvider);

      const rawToken = 'SecretRawInvitationToken_1234567890ABCDEF';
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const activationUrl = `http://localhost:3000/activate?token=${rawToken}`;
      const expiresAt = new Date(Date.now() + 72 * 3600 * 1000);

      const receipt = await mailService.sendStudentInvitationEmail({
        to: 'new.student@wise.edu',
        studentName: 'New Student',
        curatorName: 'Primary Curator',
        activationUrl,
        expiresAt,
      });

      expect(receipt.provider).toBe('memory');
      expect(receipt.accepted).toBe(true);
      expect(receipt.messageId).toMatch(/^memory-/);

      const latest = memoryProvider.getLatestEmail({
        to: 'NEW.STUDENT@WISE.EDU',
        templateName: 'student-invitation',
      });
      expect(latest).toBeDefined();
      expect(latest!.activationUrl).toBe(activationUrl);
      expect(latest!.to).toBe('new.student@wise.edu');
      expect(latest!.templateName).toBe('student-invitation');
      expect(latest!.text).toContain(activationUrl);
      expect(latest!.html).toContain(activationUrl);

      const allLogged = [
        ...logSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
        ...debugSpy.mock.calls,
      ]
        .flat()
        .map(String)
        .join('\n');

      expect(allLogged).not.toContain(rawToken);
      expect(allLogged).not.toContain(tokenHash);
      expect(allLogged).not.toContain(activationUrl);
      expect(allLogged).not.toContain('/activate?token=');
    });

    it('extracts activationUrl from email text if not passed explicitly and supports filtering/clearing', async () => {
      jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      const provider = new MemoryMailProvider();
      const url1 = 'http://localhost:3000/activate?token=FirstTokenValue_1234567890';
      const url2 = 'http://localhost:3000/activate?token=SecondTokenValue_1234567890';

      await provider.sendMail({
        to: 'one@wise.edu',
        subject: 'Invite 1',
        text: `Activate here: ${url1}`,
        html: `<a href="${url1}">Activate</a>`,
        templateName: 'student-invitation',
      });
      await provider.sendMail({
        to: 'two@wise.edu',
        subject: 'Invite 2',
        text: `Activate here: ${url2}`,
        html: `<a href="${url2}">Activate</a>`,
        templateName: 'student-invitation',
      });

      const list = provider.listEmails();
      expect(list).toHaveLength(2);
      // Newest first
      expect(list[0].to).toBe('two@wise.edu');
      expect(list[0].activationUrl).toBe(url2);
      expect(list[1].to).toBe('one@wise.edu');
      expect(list[1].activationUrl).toBe(url1);

      expect(provider.listEmails({ to: 'one@wise.edu' })).toHaveLength(1);
      expect(provider.listEmails({ limit: 1 })).toHaveLength(1);

      provider.clear();
      expect(provider.getSentEmails()).toHaveLength(0);
    });

    it('ConsoleMailProvider never logs raw tokens, token hashes, or activation URLs', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      const consoleProvider = new ConsoleMailProvider();
      const mailService = new MailService(consoleProvider);

      const rawToken = 'ConsoleSecretToken_0987654321XYZ';
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');
      const activationUrl = `http://localhost:3000/activate?token=${rawToken}`;

      await mailService.sendStudentInvitationEmail({
        to: 'console.student@wise.edu',
        studentName: 'Console Student',
        curatorName: 'Curator',
        activationUrl,
        expiresAt: new Date(Date.now() + 3600 * 1000),
      });

      const allLogged = logSpy.mock.calls.flat().map(String).join('\n');
      expect(allLogged).not.toContain(rawToken);
      expect(allLogged).not.toContain(tokenHash);
      expect(allLogged).not.toContain(activationUrl);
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
