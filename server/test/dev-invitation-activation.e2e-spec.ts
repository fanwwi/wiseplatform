import { INestApplication, Logger } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { InvitationStatus } from '@prisma/client';
import { createHash } from 'crypto';
import request from 'supertest';
import { MemoryMailProvider } from '../src/mail/memory-mail.provider';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

function extractTokenFromActivationUrl(activationUrl: string): string {
  const parsed = new URL(activationUrl);
  const token = parsed.searchParams.get('token');
  if (!token) {
    throw new Error(`No token parameter found in activation URL: ${activationUrl}`);
  }
  return token;
}

describe('Local Development Invitation Activation Workflow (E2E)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let memoryMailProvider: MemoryMailProvider;

  let adminCookies: string[];
  let curatorCookies: string[];
  let curatorId: string;

  const uniqueSuffix = `devinv-${Date.now().toString(36)}`;

  beforeAll(async () => {
    const setup = await createTestApp({
      mailProvider: 'memory',
      devMailboxEnabled: true,
    });
    app = setup.app;
    moduleRef = setup.moduleRef;
    prisma = moduleRef.get(PrismaService);
    memoryMailProvider = moduleRef.get(MemoryMailProvider);

    const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
    adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);

    const curatorEmail = `curator.${uniqueSuffix}@wise.edu`;
    const curatorPassword = 'CuratorSecure123!';
    const curatorRes = await request(app.getHttpServer())
      .post('/api/v1/curators')
      .set('Cookie', adminCookies)
      .send({
        email: curatorEmail,
        password: curatorPassword,
        fullName: 'Dev Workflow Curator',
        specialization: 'Admissions',
        region: 'Global',
        capacity: 10,
      })
      .expect(201);

    curatorId = curatorRes.body.id as string;
    curatorCookies = await loginAndGetCookies(app, curatorEmail, curatorPassword);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanupTestUsersByTag(prisma, uniqueSuffix);
    }
    if (app) {
      await app.close();
    }
  });

  it('executes complete secure local activation flow via protected dev mailbox without leaking tokens in normal APIs or logs', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log');
    const warnSpy = jest.spyOn(Logger.prototype, 'warn');
    const errorSpy = jest.spyOn(Logger.prototype, 'error');

    try {
      // Clear in-memory mailbox via protected dev endpoint (Admin only)
      await request(app.getHttpServer())
        .delete('/api/v1/dev/mailbox')
        .set('Cookie', adminCookies)
        .expect(200)
        .expect({ cleared: true });

      // Step 1: Admin creates a student with a Primary Curator (pending account)
      const studentEmail = `student.${uniqueSuffix}@student.wise.edu`;
      const createStudentRes = await request(app.getHttpServer())
        .post('/api/v1/students')
        .set('Cookie', adminCookies)
        .send({
          email: studentEmail,
          fullName: 'Local Dev Student',
          country: 'Kyrgyzstan',
          city: 'Bishkek',
          targetCountry: 'United States',
          major: 'Computer Science',
          primaryCuratorId: curatorId,
          sendInvitation: false,
        })
        .expect(201);

      const studentId = createStudentRes.body.student.id as string;
      expect(createStudentRes.body.student.user.isActive).toBe(false);

      // Step 2: Admin creates student invitation via normal API
      const createInviteRes = await request(app.getHttpServer())
        .post(`/api/v1/students/${studentId}/invitations`)
        .set('Cookie', adminCookies)
        .send({})
        .expect(201);

      // Requirement 5: Never expose invitation tokens, hashes, or activation URLs in normal responses
      expect(createInviteRes.body.status).toBe(InvitationStatus.PENDING);
      expect(createInviteRes.body.token).toBeUndefined();
      expect(createInviteRes.body.rawToken).toBeUndefined();
      expect(createInviteRes.body.tokenHash).toBeUndefined();
      expect(createInviteRes.body.activationUrl).toBeUndefined();
      expect(createInviteRes.body.mailDelivery).toEqual(
        expect.objectContaining({
          provider: 'memory',
          accepted: true,
        }),
      );

      // Normal list endpoint also never exposes token or hash
      const listInviteRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentId}/invitations`)
        .set('Cookie', adminCookies)
        .expect(200);
      expect(listInviteRes.body).toHaveLength(1);
      expect(listInviteRes.body[0].token).toBeUndefined();
      expect(listInviteRes.body[0].tokenHash).toBeUndefined();
      expect(listInviteRes.body[0].activationUrl).toBeUndefined();

      // Step 3: MemoryMailProvider captured the email
      expect(memoryMailProvider.getLastEmailTo(studentEmail)).toBeDefined();

      // Step 4: Dev mailbox inspection is strictly protected (unauthenticated -> 401, Curator -> 403)
      await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .query({ to: studentEmail })
        .expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox/latest')
        .query({ to: studentEmail })
        .expect(401);

      await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .set('Cookie', curatorCookies)
        .query({ to: studentEmail })
        .expect(403);

      await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox/latest')
        .set('Cookie', curatorCookies)
        .query({ to: studentEmail })
        .expect(403);

      // Step 5: Developer (Admin) retrieves captured activation URL from protected dev mailbox
      const mailboxListRes = await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .set('Cookie', adminCookies)
        .query({ to: studentEmail, templateName: 'student-invitation' })
        .expect(200);

      expect(mailboxListRes.headers['cache-control']).toContain('no-store');
      expect(mailboxListRes.body.provider).toBe('memory');
      expect(mailboxListRes.body.count).toBe(1);
      expect(mailboxListRes.body.emails[0].to).toBe(studentEmail);
      expect(mailboxListRes.body.emails[0].activationUrl).toMatch(
        /^http:\/\/localhost:3000\/activate\?token=[A-Za-z0-9_-]+$/,
      );

      const latestRes = await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox/latest')
        .set('Cookie', adminCookies)
        .query({ to: studentEmail, templateName: 'student-invitation' })
        .expect(200);

      expect(latestRes.headers['cache-control']).toContain('no-store');
      const activationUrl = latestRes.body.activationUrl as string;
      const rawToken = extractTokenFromActivationUrl(activationUrl);
      const expectedTokenHash = createHash('sha256').update(rawToken).digest('hex');

      // Ensure normal invitation responses did not contain rawToken or tokenHash anywhere
      expect(JSON.stringify(createInviteRes.body)).not.toContain(rawToken);
      expect(JSON.stringify(createInviteRes.body)).not.toContain(expectedTokenHash);
      expect(JSON.stringify(listInviteRes.body)).not.toContain(rawToken);
      expect(JSON.stringify(listInviteRes.body)).not.toContain(expectedTokenHash);

      // Verify DB stores only SHA-256 hash
      const dbInvitation = await prisma.studentInvitation.findUniqueOrThrow({
        where: { id: createInviteRes.body.id as string },
      });
      expect(dbInvitation.tokenHash).toBe(expectedTokenHash);
      expect(dbInvitation.tokenHash).not.toBe(rawToken);

      // Step 6: Student opens /activate -> frontend calls GET /api/v1/invitations/verify
      const verifyRes = await request(app.getHttpServer())
        .get('/api/v1/invitations/verify')
        .query({ token: rawToken })
        .expect(200);

      expect(verifyRes.body).toEqual(
        expect.objectContaining({
          valid: true,
          email: studentEmail,
          fullName: 'Local Dev Student',
        }),
      );

      // Step 7: Student sets password via POST /api/v1/invitations/activate
      const studentPassword = 'StudentLocalDev123!';
      const activateRes = await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawToken, password: studentPassword })
        .expect(200);

      expect(activateRes.body.activated).toBe(true);
      expect(activateRes.body.user.email).toBe(studentEmail);
      expect(activateRes.body.user.isActive).toBe(true);
      expect(activateRes.body.user.passwordHash).toBeUndefined();

      // Step 8: Invitation is consumed in DB
      const consumedInvitation = await prisma.studentInvitation.findUniqueOrThrow({
        where: { id: dbInvitation.id },
      });
      expect(consumedInvitation.status).toBe(InvitationStatus.ACCEPTED);
      expect(consumedInvitation.acceptedAt).toBeInstanceOf(Date);

      // Step 9: Student can log in with the new credentials
      const studentCookies = await loginAndGetCookies(
        app,
        studentEmail,
        studentPassword,
      );
      const meRes = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', studentCookies)
        .expect(200);
      expect(meRes.body.email).toBe(studentEmail);
      expect(meRes.body.isActive).toBe(true);

      // Student cannot access dev mailbox (403)
      await request(app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .set('Cookie', studentCookies)
        .expect(403);

      // Step 10: Reusing the invitation token is rejected
      await request(app.getHttpServer())
        .get('/api/v1/invitations/verify')
        .query({ token: rawToken })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawToken, password: 'AnotherStrongPassword123!' })
        .expect(400);

      // Requirement 6: Verify raw token, token hash, and activation URL were NEVER logged
      const allLogOutput = [
        ...logSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
      ]
        .flat()
        .map(String)
        .join('\n');

      expect(allLogOutput).not.toContain(rawToken);
      expect(allLogOutput).not.toContain(expectedTokenHash);
      expect(allLogOutput).not.toContain(activationUrl);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('rejects expired invitation tokens with 410 Gone', async () => {
    const expiredEmail = `expired.${uniqueSuffix}@student.wise.edu`;
    const createStudentRes = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', adminCookies)
      .send({
        email: expiredEmail,
        fullName: 'Expired Invite Student',
        primaryCuratorId: curatorId,
        sendInvitation: true,
      })
      .expect(201);

    const invitationId = createStudentRes.body.invitation.id as string;
    const latestRes = await request(app.getHttpServer())
      .get('/api/v1/dev/mailbox/latest')
      .set('Cookie', adminCookies)
      .query({ to: expiredEmail })
      .expect(200);
    const rawToken = extractTokenFromActivationUrl(latestRes.body.activationUrl as string);

    // Force only this test invitation to be expired
    await prisma.studentInvitation.update({
      where: { id: invitationId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    await request(app.getHttpServer())
      .get('/api/v1/invitations/verify')
      .query({ token: rawToken })
      .expect(410);

    await request(app.getHttpServer())
      .post('/api/v1/invitations/activate')
      .send({ token: rawToken, password: 'ExpiredAttempt123!' })
      .expect(410);

    const updated = await prisma.studentInvitation.findUniqueOrThrow({
      where: { id: invitationId },
    });
    expect(updated.status).toBe(InvitationStatus.EXPIRED);
  });

  it('disables /api/v1/dev/mailbox (404) when DEV_MAILBOX_ENABLED=false or MAIL_PROVIDER=console', async () => {
    const disabledSetup = await createTestApp({
      mailProvider: 'memory',
      devMailboxEnabled: false,
    });
    try {
      const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
      const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
      const cookies = await loginAndGetCookies(
        disabledSetup.app,
        adminEmail,
        adminPassword,
      );

      await request(disabledSetup.app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .set('Cookie', cookies)
        .expect(404);
    } finally {
      await disabledSetup.app.close();
    }

    const consoleSetup = await createTestApp({
      mailProvider: 'console',
      devMailboxEnabled: true,
    });
    try {
      const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
      const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
      const cookies = await loginAndGetCookies(
        consoleSetup.app,
        adminEmail,
        adminPassword,
      );

      await request(consoleSetup.app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .set('Cookie', cookies)
        .expect(404);
    } finally {
      await consoleSetup.app.close();
    }

    const previousNodeEnv = process.env.NODE_ENV;
    const prodSetup = await createTestApp({
      nodeEnv: 'production',
      mailProvider: 'console',
      devMailboxEnabled: false,
    });
    try {
      const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
      const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
      const cookies = await loginAndGetCookies(
        prodSetup.app,
        adminEmail,
        adminPassword,
      );

      await request(prodSetup.app.getHttpServer())
        .get('/api/v1/dev/mailbox')
        .set('Cookie', cookies)
        .expect(404);

      await request(prodSetup.app.getHttpServer())
        .get('/api/v1/dev/mailbox/latest')
        .set('Cookie', cookies)
        .expect(404);
    } finally {
      await prodSetup.app.close();
      process.env.NODE_ENV = previousNodeEnv;
    }
  });
});
