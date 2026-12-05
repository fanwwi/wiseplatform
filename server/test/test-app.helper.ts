import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { validateEnvironment } from '../src/config/env.validation';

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
