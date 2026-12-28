import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { json } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { evaluateCsrfRequest } from './common/security/csrf.middleware';
import { SecurityRateLimiter } from './common/security/security-rate-limiter.service';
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
  const swaggerOptInProd = process.env.SWAGGER_PRODUCTION_OPT_IN === 'true';
  const swaggerEnabled =
    nodeEnv === 'production'
      ? rawSwaggerEnv === 'true' && swaggerOptInProd
      : rawSwaggerEnv !== undefined
        ? configService.get<boolean>('SWAGGER_ENABLED', false)
        : true;

  // Configurable reverse-proxy hop trust so Secure cookies & req.ip match deployment topology
  const trustProxyHops = configService.get<number>('TRUST_PROXY_HOPS', 1);
  const httpInstance = app.getHttpAdapter().getInstance() as {
    set?: (key: string, val: unknown) => void;
  };
  if (typeof httpInstance?.set === 'function') {
    httpInstance.set('trust proxy', trustProxyHops);
  }

  const allowedOrigins = frontendOrigin
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => Boolean(origin) && origin !== '*');

  app.setGlobalPrefix(apiPrefix);

  app.use(json({ limit: '1mb' }));

  const defaultHelmet = helmet({
    strictTransportSecurity:
      nodeEnv === 'production'
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
  });
  const docsHelmet = helmet({
    contentSecurityPolicy: false,
    strictTransportSecurity:
      nodeEnv === 'production'
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
  });
  app.use(
    (
      req: { path?: string },
      res: unknown,
      next: () => void,
    ) => {
      const normalized = (req.path || '').toLowerCase();
      if (swaggerEnabled && normalized.startsWith(`/${apiPrefix.toLowerCase()}/docs`)) {
        (docsHelmet as (r: unknown, s: unknown, n: () => void) => void)(req, res, next);
        return;
      }
      (defaultHelmet as (r: unknown, s: unknown, n: () => void) => void)(req, res, next);
    },
  );
  app.use(cookieParser());

  // Enable CORS before CSRF/rate-limit middleware so 403/429 responses retain CORS headers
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

  // Strict CSRF protection for cookie-authenticated state-changing requests and browser form/origin checks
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
      const decision = evaluateCsrfRequest(req, allowedOrigins, {
        cookieNames: [
          AUTH_COOKIE_NAMES.ACCESS_TOKEN,
          AUTH_COOKIE_NAMES.REFRESH_TOKEN,
        ],
        nodeEnv,
      });
      if (!decision.allowed) {
        res.status(403).json({
          statusCode: 403,
          message: decision.reason || 'Blocked cross-origin request.',
        });
        return;
      }
      next();
    },
  );

  // Bounded / Redis-backed sliding-window rate limiter on auth, token, and heavy endpoints
  if (nodeEnv !== 'test' && process.env.RATE_LIMIT_DISABLED !== 'true') {
    const rateLimiter = app.get(SecurityRateLimiter);
    const windowMs = 15 * 60 * 1000;
    const normalizedPrefix = `/${apiPrefix.toLowerCase()}`;
    const rateLimits = new Map<string, number>([
      [`${normalizedPrefix}/auth/login`, 30],
      [`${normalizedPrefix}/auth/refresh`, 40],
      [`${normalizedPrefix}/auth/change-password`, 15],
      [`${normalizedPrefix}/documents/upload`, 60],
      [`${normalizedPrefix}/documents/presign-upload`, 60],
      [`${normalizedPrefix}/reports/export`, 30],
      [`${normalizedPrefix}/statistics/export/pdf`, 30],
      [`${normalizedPrefix}/integrations/google-calendar/callback`, 30],
      [`${normalizedPrefix}/health`, 120],
    ]);
    const replaceFilePattern = new RegExp(
      `^${normalizedPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/documents/[^/]+/replace-file$`,
    );
    app.use(
      async (
        req: { path?: string; ip?: string },
        res: {
          setHeader: (name: string, val: string) => void;
          status: (code: number) => { json: (body: unknown) => void };
        },
        next: () => void,
      ) => {
        const normalizedPath = req.path
          ? req.path.toLowerCase().replace(/\/+$/, '')
          : '';
        let maxAttempts = normalizedPath ? rateLimits.get(normalizedPath) : undefined;
        let rateBucketPath = normalizedPath;
        if (!maxAttempts && normalizedPath && replaceFilePattern.test(normalizedPath)) {
          maxAttempts = 30;
          rateBucketPath = `${normalizedPrefix}/documents/:id/replace-file`;
        }
        if (maxAttempts && rateBucketPath) {
          const key = `http:${req.ip || 'unknown'}:${rateBucketPath}`;
          const decision = await rateLimiter.consume(key, maxAttempts, windowMs);
          if (!decision.allowed) {
            res.setHeader('Retry-After', String(decision.retryAfterSeconds));
            res.status(429).json({
              statusCode: 429,
              message: 'Too many requests. Please wait a few minutes and try again.',
            });
            return;
          }
        }
        next();
      },
    );
  }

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
      .addTag('Student Requests', 'Student requests to Primary Curator with file attachments and approval review')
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
