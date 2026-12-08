import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AUTH_COOKIE_NAMES } from './modules/auth/auth.constants';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 4000);
  const apiPrefix = configService.get<string>('API_PREFIX', 'api/v1');
  const frontendOrigin = configService.get<string>(
    'FRONTEND_ORIGIN',
    'http://localhost:3000',
  );
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const rawSwaggerEnv = process.env.SWAGGER_ENABLED;
  const swaggerEnabled =
    rawSwaggerEnv !== undefined
      ? configService.get<boolean>('SWAGGER_ENABLED', false)
      : nodeEnv !== 'production';

  // Trust first reverse-proxy hop (Render / Railway / Fly / Nginx) so HTTPS Secure cookies & req.ip work accurately
  const httpInstance = app.getHttpAdapter().getInstance() as {
    set?: (key: string, val: unknown) => void;
  };
  if (typeof httpInstance?.set === 'function') {
    httpInstance.set('trust proxy', 1);
  }

  const allowedOrigins = frontendOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => Boolean(origin) && origin !== '*');

  app.setGlobalPrefix(apiPrefix);

  app.use(
    helmet({
      contentSecurityPolicy: swaggerEnabled ? false : undefined,
    }),
  );
  app.use(cookieParser());

  // Lightweight CSRF Origin allowlist check for cookie-authenticated state-changing requests
  app.use(
    (
      req: {
        method?: string;
        headers?: Record<string, string | string[] | undefined>;
        cookies?: Record<string, string>;
      },
      res: { status: (code: number) => { json: (body: unknown) => void } },
      next: () => void,
    ) => {
      const method = (req.method || 'GET').toUpperCase();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        const originHeader = req.headers?.origin;
        const rawOrigin = Array.isArray(originHeader)
          ? originHeader[0]
          : originHeader;
        const normalizedOrigin = rawOrigin
          ? rawOrigin.trim().replace(/\/+$/, '')
          : '';
        const hasAuthCookie = Boolean(
          req.cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN] ||
            req.cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN],
        );
        if (
          normalizedOrigin &&
          hasAuthCookie &&
          !allowedOrigins.includes(normalizedOrigin)
        ) {
          res.status(403).json({
            statusCode: 403,
            message: 'Blocked cross-origin request.',
          });
          return;
        }
      }
      next();
    },
  );

  // Per-IP sliding-window rate limiter on auth & public token endpoints
  if (nodeEnv !== 'test' && process.env.RATE_LIMIT_DISABLED !== 'true') {
    const rateBuckets = new Map<string, number[]>();
    const windowMs = 15 * 60 * 1000;
    const maxAttempts = 30;
    const sensitivePaths = new Set([
      `/${apiPrefix}/auth/login`,
      `/${apiPrefix}/auth/refresh`,
      `/${apiPrefix}/invitations/verify`,
      `/${apiPrefix}/invitations/activate`,
    ]);
    app.use(
      (
        req: { path?: string; ip?: string },
        res: {
          setHeader: (name: string, val: string) => void;
          status: (code: number) => { json: (body: unknown) => void };
        },
        next: () => void,
      ) => {
        if (req.path && sensitivePaths.has(req.path)) {
          const nowTs = Date.now();
          const key = `${req.ip || 'unknown'}:${req.path}`;
          const recent = (rateBuckets.get(key) || []).filter(
            (ts) => nowTs - ts < windowMs,
          );
          if (recent.length >= maxAttempts) {
            res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
            res.status(429).json({
              statusCode: 429,
              message: 'Too many requests. Please wait a few minutes and try again.',
            });
            return;
          }
          recent.push(nowTs);
          rateBuckets.set(key, recent);
        }
        next();
      },
    );
  }

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      // Allow same-origin / server-to-server / healthcheck calls with no Origin header
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.trim().replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        callback(null, true);
        return;
      }
      logger.warn(`Blocked CORS request from disallowed origin: ${origin}`);
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 86400,
  });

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

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('WISE Admissions Platform API')
      .setDescription(
        [
          'Production REST API (OpenAPI 3.0) for the WISE Admissions Management Platform.',
          '',
          '### Authentication',
          '- Login (`POST /api/v1/auth/login`) issues Secure `HttpOnly` cookies (`wise_access_token`, `wise_refresh_token`).',
          '- Refresh tokens rotate atomically (`POST /api/v1/auth/refresh`) with token-family reuse detection.',
          '- Bearer tokens (`Authorization: Bearer <token>`) are also accepted for API tooling.',
          '',
          '### Role & Ownership Model',
          '- **ADMIN** (singleton): Full system read/write access across all modules.',
          '- **PRIMARY CURATOR**: Read/write coaching access to actively assigned students only.',
          '- **SECONDARY CURATOR**: Strictly read-only advisory access to actively assigned students.',
          '- **STUDENT**: Self-scoped access to permitted profile, academic, goal, assignment, and application endpoints (never internal notes or issues).',
        ].join('\n'),
      )
      .setVersion('1.3.0')
      .addTag('Health', 'Service, PostgreSQL, and Redis readiness diagnostics')
      .addTag('Auth', 'Login, HttpOnly cookie sessions, refresh token rotation, and logout')
      .addTag('Invitations', '7-step student account invitation, verification, and activation lifecycle')
      .addTag('Users', 'Platform user accounts (Admin only)')
      .addTag('Students', 'Student roster, 360° profiles, archiving, and curator assignments')
      .addTag('Academic Profiles', 'GPA, school history, versioned academic records, test scores, activities & honors')
      .addTag('Curators', 'Curator roster, student assignments, and workload/progress analytics')
      .addTag('Goals & Milestones', 'Weighted admission goals, milestones, review approval, and plan history')
      .addTag('Universities & Admission Cycles', 'Shared university catalog, programs, and admission cycles')
      .addTag('Applications & Requirements', 'Per-student university applications, checklists, and curator reviews')
      .addTag('Assignments', 'Assignment templates, categories, and individual student assignments')
      .addTag('Submissions', 'Preserved student submission attempts and attachments')
      .addTag('Deadlines', 'Student deadlines and immutable reschedule history')
      .addTag('Documents', 'Student document metadata and private S3 presigned download URLs')
      .addTag('Resources', 'Study resource library and categories')
      .addTag('Notifications', 'One-way role-scoped notifications')
      .addTag('Issues', 'Staff-only student issues and audit history')
      .addTag('Notes', 'Staff-only internal notes (with admin-only confidentiality)')
      .addTag('Reports', 'Admin analytics and cohort overview metrics')
      .addTag('Activity Logs', 'Role-scoped platform audit log')
      .addTag('Settings', 'Singleton platform configuration (Admin only)')
      .addCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN, {
        type: 'apiKey',
        in: 'cookie',
        name: AUTH_COOKIE_NAMES.ACCESS_TOKEN,
      })
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${apiPrefix}/docs`, app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        withCredentials: true,
        docExpansion: 'none',
        filter: true,
      },
    });
    logger.log(
      `Swagger documentation available at http://localhost:${port}/${apiPrefix}/docs`,
    );
  }

  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(
    `WISE backend running at http://localhost:${port}/${apiPrefix}`,
  );
}

void bootstrap();
