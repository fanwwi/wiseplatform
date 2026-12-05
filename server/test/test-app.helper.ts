import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { validateEnvironment } from '../src/config/env.validation';
import { PrismaService } from '../src/prisma/prisma.service';

export async function createTestApp(overrides?: {
  nodeEnv?: 'development' | 'test' | 'production';
  mailProvider?: 'memory' | 'console' | 'smtp';
  devMailboxEnabled?: boolean;
}): Promise<{
  app: INestApplication;
  moduleRef: TestingModule;
}> {
  if (overrides?.nodeEnv !== undefined) {
    process.env.NODE_ENV = overrides.nodeEnv;
  }
  process.env.MAIL_PROVIDER = overrides?.mailProvider ?? 'memory';
  process.env.DEV_MAILBOX_ENABLED =
    overrides?.devMailboxEnabled === undefined
      ? 'true'
      : String(overrides.devMailboxEnabled);
  process.env.REDIS_ENABLED = 'false';

  const moduleBuilder = Test.createTestingModule({
    imports: [AppModule],
  });

  if (overrides) {
    const mergedEnv: Record<string, unknown> = {
      ...process.env,
      ...(overrides.nodeEnv !== undefined ? { NODE_ENV: overrides.nodeEnv } : {}),
      ...(overrides.mailProvider !== undefined
        ? { MAIL_PROVIDER: overrides.mailProvider }
        : {}),
      ...(overrides.devMailboxEnabled !== undefined
        ? { DEV_MAILBOX_ENABLED: String(overrides.devMailboxEnabled) }
        : {}),
      REDIS_ENABLED: 'false',
    };

    const validatedConfig = validateEnvironment(mergedEnv);
    const overriddenConfigService = new ConfigService(
      validatedConfig as unknown as Record<string, unknown>,
    );
    moduleBuilder.overrideProvider(ConfigService).useValue(overriddenConfigService);
  }

  const moduleRef = await moduleBuilder.compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  await app.init();
  return { app, moduleRef };
}

export async function loginAndGetCookies(
  app: INestApplication,
  email: string,
  password: string,
): Promise<string[]> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);

  const rawCookies = res.headers['set-cookie'];
  const cookies = Array.isArray(rawCookies)
    ? rawCookies
    : rawCookies
      ? [rawCookies]
      : [];

  return cookies.map((c: string) => c.split(';')[0]);
}

/**
 * Transaction-safe cleanup helper for E2E test suites.
 * Deletes ONLY non-ADMIN test users whose email contains the exact per-run tag
 * (plus their dependent test rows in FK order), never touching Admin or real records.
 */
export async function cleanupTestUsersByTag(
  prisma: PrismaService,
  uniqueTag: string,
): Promise<void> {
  if (!uniqueTag || uniqueTag.trim().length < 6) {
    throw new Error('cleanupTestUsersByTag requires a non-trivial unique tag.');
  }

  await prisma.$transaction(async (tx) => {
    const users = await tx.user.findMany({
      where: {
        role: { not: UserRole.ADMIN },
        email: { contains: uniqueTag.toLowerCase() },
      },
      select: {
        id: true,
        studentProfile: { select: { id: true } },
        curatorProfile: { select: { id: true } },
      },
    });

    if (users.length === 0) return;

    const userIds = users.map((u) => u.id);
    const studentIds = users
      .map((u) => u.studentProfile?.id)
      .filter((id): id is string => Boolean(id));
    const curatorIds = users
      .map((u) => u.curatorProfile?.id)
      .filter((id): id is string => Boolean(id));

    await tx.reviewComment.deleteMany({
      where: {
        OR: [
          { authorId: { in: userIds } },
          { review: { assignment: { studentId: { in: studentIds } } } },
        ],
      },
    });
    await tx.assignmentReview.deleteMany({
      where: {
        OR: [
          { reviewerId: { in: userIds } },
          { assignment: { studentId: { in: studentIds } } },
        ],
      },
    });
    await tx.assignmentSubmission.deleteMany({
      where: {
        OR: [
          { studentId: { in: studentIds } },
          { assignment: { studentId: { in: studentIds } } },
        ],
      },
    });
    await tx.deadlineHistory.deleteMany({
      where: {
        OR: [
          { changedById: { in: userIds } },
          { deadline: { studentId: { in: studentIds } } },
        ],
      },
    });
    await tx.deadline.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { createdById: { in: userIds } }],
      },
    });
    await tx.studentAssignment.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { assignedById: { in: userIds } }],
      },
    });
    await tx.studentIssueHistory.deleteMany({
      where: {
        OR: [
          { changedById: { in: userIds } },
          { issue: { studentId: { in: studentIds } } },
        ],
      },
    });
    await tx.studentIssue.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { reportedById: { in: userIds } }],
      },
    });
    await tx.curatorNote.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { authorId: { in: userIds } }],
      },
    });
    await tx.goalHistory.deleteMany({
      where: {
        OR: [
          { changedById: { in: userIds } },
          { goal: { studentId: { in: studentIds } } },
        ],
      },
    });
    await tx.goal.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { createdById: { in: userIds } }],
      },
    });
    await tx.universityApplication.deleteMany({
      where: { studentId: { in: studentIds } },
    });
    await tx.academicRecordHistory.deleteMany({
      where: {
        OR: [
          { changedById: { in: userIds } },
          { record: { studentId: { in: studentIds } } },
        ],
      },
    });
    await tx.academicRecord.deleteMany({
      where: { studentId: { in: studentIds } },
    });
    await tx.studentSchool.deleteMany({
      where: { studentId: { in: studentIds } },
    });
    await tx.testScore.deleteMany({
      where: { studentId: { in: studentIds } },
    });
    await tx.studentActivity.deleteMany({
      where: { studentId: { in: studentIds } },
    });
    await tx.document.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { uploadedById: { in: userIds } }],
      },
    });
    await tx.studentGroupMembership.deleteMany({
      where: { studentId: { in: studentIds } },
    });
    await tx.studentInvitation.deleteMany({
      where: {
        OR: [
          { studentId: { in: studentIds } },
          { userId: { in: userIds } },
          { invitedById: { in: userIds } },
        ],
      },
    });
    await tx.curatorStudentAssignment.deleteMany({
      where: {
        OR: [{ studentId: { in: studentIds } }, { curatorId: { in: curatorIds } }],
      },
    });
    await tx.studentProfile.deleteMany({
      where: { id: { in: studentIds } },
    });
    await tx.curatorProfile.deleteMany({
      where: { id: { in: curatorIds } },
    });
    await tx.user.deleteMany({
      where: { id: { in: userIds } },
    });
  });
}
