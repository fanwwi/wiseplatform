import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

export enum CookieSameSite {
  Lax = 'lax',
  Strict = 'strict',
  None = 'none',
}

export enum StorageProviderType {
  S3 = 's3',
}

export enum MailProviderType {
  Console = 'console',
  Smtp = 'smtp',
  Memory = 'memory',
}

function toBoolean({ value }: { value: unknown }): boolean | unknown {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
  }
  return value;
}

function toOptionalNumber(defaultValue: number) {
  return ({ value }: { value: unknown }) =>
    value === undefined || value === '' ? defaultValue : Number(value);
}

export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @Transform(toOptionalNumber(4000))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 4000;

  @IsString()
  @IsNotEmpty()
  API_PREFIX = 'api/v1';

  @IsString()
  @IsNotEmpty()
  APP_TIMEZONE = 'UTC';

  @IsString()
  @IsNotEmpty()
  FRONTEND_ORIGIN = 'http://localhost:3000';

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @Transform(toBoolean)
  @IsBoolean()
  REDIS_ENABLED = false;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST = 'localhost';

  @Transform(toOptionalNumber(6379))
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT = 6379;

  @IsOptional()
  @IsString()
  REDIS_PASSWORD?: string;

  @Transform(toOptionalNumber(0))
  @IsInt()
  @Min(0)
  REDIS_DB = 0;

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  JWT_ACCESS_EXPIRES_IN = '30m';

  @IsString()
  @MinLength(32)
  JWT_REFRESH_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  JWT_REFRESH_EXPIRES_IN = '30d';

  @IsString()
  @IsNotEmpty()
  SESSION_MAX_LIFETIME = '90d';

  @Transform(toOptionalNumber(180))
  @IsInt()
  @Min(30)
  @Max(3600)
  PRESENCE_ONLINE_TIMEOUT_SECONDS = 180;

  @Transform(toOptionalNumber(900))
  @IsInt()
  @Min(60)
  @Max(86400)
  PRESENCE_RECENT_TIMEOUT_SECONDS = 900;

  @Transform(toOptionalNumber(60))
  @IsInt()
  @Min(15)
  @Max(600)
  PRESENCE_DB_SYNC_INTERVAL_SECONDS = 60;

  @Transform(toOptionalNumber(3))
  @IsInt()
  @Min(1)
  @Max(30)
  INACTIVITY_REMINDER_DAYS = 3;

  @Transform(toOptionalNumber(72))
  @IsInt()
  @Min(12)
  @Max(720)
  INACTIVITY_REMINDER_COOLDOWN_HOURS = 72;

  @Transform(toBoolean)
  @IsBoolean()
  COOKIE_SECURE = false;

  @IsEnum(CookieSameSite)
  COOKIE_SAME_SITE: CookieSameSite = CookieSameSite.Lax;

  @IsOptional()
  @IsString()
  COOKIE_DOMAIN?: string;

  @IsOptional()
  @IsString()
  @MinLength(16)
  CREDENTIAL_VAULT_SECRET?: string;

  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_ENABLED = true;

  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_PRODUCTION_OPT_IN = false;

  @Transform(toBoolean)
  @IsBoolean()
  RATE_LIMIT_DISABLED = false;

  @Transform(toOptionalNumber(1))
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY_HOPS = 1;

  @IsOptional()
  @IsString()
  REDIS_URL?: string;

  // Private S3-Compatible Storage (MinIO / Cloudflare R2 / AWS S3)
  @IsOptional()
  @IsEnum(StorageProviderType)
  STORAGE_PROVIDER: StorageProviderType = StorageProviderType.S3;

  @IsOptional()
  @IsString()
  STORAGE_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  STORAGE_REGION = 'us-east-1';

  @IsOptional()
  @IsString()
  STORAGE_BUCKET = 'wise-private-files';

  @IsOptional()
  @IsString()
  STORAGE_ACCESS_KEY?: string;

  @IsOptional()
  @IsString()
  STORAGE_SECRET_KEY?: string;

  @Transform(toBoolean)
  @IsBoolean()
  STORAGE_FORCE_PATH_STYLE = true;

  @Transform(toOptionalNumber(300))
  @IsInt()
  @Min(30)
  @Max(3600)
  STORAGE_PRESIGNED_URL_TTL_SECONDS = 300;

  // Email Delivery Provider Abstraction
  @IsOptional()
  @IsEnum(MailProviderType)
  MAIL_PROVIDER: MailProviderType = MailProviderType.Console;

  @Transform(toBoolean)
  @IsBoolean()
  DEV_MAILBOX_ENABLED = false;

  @IsOptional()
  @IsString()
  MAIL_FROM = 'WISE Admissions Platform <no-reply@wise.edu>';

  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @Transform(toOptionalNumber(587))
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT = 587;

  @Transform(toBoolean)
  @IsBoolean()
  SMTP_SECURE = false;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASS?: string;

  // Google Calendar OAuth 2.0 Integration (optional unless Google Calendar feature enabled)
  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  GOOGLE_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  GOOGLE_REDIRECT_URI?: string;

  @IsOptional()
  @IsString()
  GOOGLE_TOKEN_ENCRYPTION_KEY?: string;

  // Secure Video Playback & Provider Configuration (e.g., Cloudflare Stream)
  @IsOptional()
  @IsString()
  @MinLength(32)
  VIDEO_PLAYBACK_TOKEN_SECRET?: string;

  @Transform(toOptionalNumber(900))
  @IsInt()
  @Min(60)
  @Max(3600)
  VIDEO_PLAYBACK_TOKEN_TTL_SECONDS = 900;

  @Transform(toOptionalNumber(120))
  @IsInt()
  @Min(5)
  @Max(600)
  VIDEO_AUTHZ_CACHE_TTL_SECONDS = 120;

  @Transform(toBoolean)
  @IsBoolean()
  VIDEO_WATERMARK_ENABLED = true;

  @IsOptional()
  @IsString()
  CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN?: string;

  @IsOptional()
  @IsString()
  CLOUDFLARE_STREAM_SIGNING_KEY_ID?: string;

  @IsOptional()
  @IsString()
  CLOUDFLARE_STREAM_SIGNING_KEY_PEM?: string;

  @IsOptional()
  @IsString()
  CLOUDFLARE_STREAM_ALLOWED_ORIGINS?: string;
}

export function validateEnvironment(config: Record<string, unknown>): EnvironmentVariables {
  const normalizedConfig: Record<string, unknown> = { ...config };
  const isProdConfig =
    String(normalizedConfig.NODE_ENV || '').trim().toLowerCase() ===
    NodeEnvironment.Production;

  if (isProdConfig) {
    if (normalizedConfig.SWAGGER_ENABLED === undefined) {
      normalizedConfig.SWAGGER_ENABLED = false;
    }
    if (normalizedConfig.COOKIE_SECURE === undefined) {
      normalizedConfig.COOKIE_SECURE = true;
    }
  }

  const validated = plainToInstance(EnvironmentVariables, normalizedConfig, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const details = errors
      .map((err) => {
        const constraints = err.constraints ? Object.values(err.constraints).join(', ') : 'invalid';
        return `  - ${err.property}: ${constraints}`;
      })
      .join('\n');

    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  if (validated.JWT_ACCESS_SECRET === validated.JWT_REFRESH_SECRET) {
    throw new Error(
      'Invalid environment configuration:\n  - JWT_REFRESH_SECRET: must be distinct from JWT_ACCESS_SECRET',
    );
  }

  if (
    validated.CREDENTIAL_VAULT_SECRET &&
    (validated.CREDENTIAL_VAULT_SECRET === validated.JWT_ACCESS_SECRET ||
      validated.CREDENTIAL_VAULT_SECRET === validated.JWT_REFRESH_SECRET)
  ) {
    throw new Error(
      'Invalid environment configuration:\n  - CREDENTIAL_VAULT_SECRET: must be strictly independent of JWT signing secrets',
    );
  }

  if (
    validated.VIDEO_PLAYBACK_TOKEN_SECRET &&
    (validated.VIDEO_PLAYBACK_TOKEN_SECRET === validated.JWT_ACCESS_SECRET ||
      validated.VIDEO_PLAYBACK_TOKEN_SECRET === validated.JWT_REFRESH_SECRET)
  ) {
    throw new Error(
      'Invalid environment configuration:\n  - VIDEO_PLAYBACK_TOKEN_SECRET: must be strictly independent of JWT signing secrets',
    );
  }

  if (validated.NODE_ENV === NodeEnvironment.Production) {
    const prodErrors: string[] = [];
    if (!validated.CREDENTIAL_VAULT_SECRET || validated.CREDENTIAL_VAULT_SECRET.length < 32) {
      prodErrors.push(
        '  - CREDENTIAL_VAULT_SECRET: dedicated secret of at least 32 characters is required in production',
      );
    }
    if (validated.SWAGGER_ENABLED && !validated.SWAGGER_PRODUCTION_OPT_IN) {
      prodErrors.push(
        '  - SWAGGER_ENABLED: Swagger UI is disabled by default in production; set SWAGGER_PRODUCTION_OPT_IN=true to opt in intentionally',
      );
    }
    if (validated.MAIL_PROVIDER === MailProviderType.Memory) {
      prodErrors.push(
        '  - MAIL_PROVIDER: memory mail provider is strictly disabled in production',
      );
    }
    if (validated.MAIL_PROVIDER === MailProviderType.Smtp && !validated.SMTP_HOST?.trim()) {
      prodErrors.push(
        '  - SMTP_HOST: SMTP_HOST is required when MAIL_PROVIDER=smtp in production',
      );
    }
    if (validated.DEV_MAILBOX_ENABLED) {
      prodErrors.push(
        '  - DEV_MAILBOX_ENABLED: development mailbox inspection is strictly disabled in production',
      );
    }
    if (validated.RATE_LIMIT_DISABLED) {
      prodErrors.push(
        '  - RATE_LIMIT_DISABLED: rate limiting cannot be disabled in production',
      );
    }
    if (!validated.COOKIE_SECURE) {
      prodErrors.push(
        '  - COOKIE_SECURE: must be true in production',
      );
    }
    if (
      validated.REDIS_ENABLED &&
      !validated.REDIS_URL?.trim() &&
      !validated.REDIS_PASSWORD?.trim()
    ) {
      prodErrors.push(
        '  - REDIS_PASSWORD: password authentication (or REDIS_URL with credentials) is required when REDIS_ENABLED=true in production',
      );
    }
    if (
      (validated.GOOGLE_CLIENT_ID?.trim() || validated.GOOGLE_CLIENT_SECRET?.trim()) &&
      (!validated.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim() ||
        validated.GOOGLE_TOKEN_ENCRYPTION_KEY.trim().length < 32 ||
        validated.GOOGLE_TOKEN_ENCRYPTION_KEY.trim() === validated.JWT_ACCESS_SECRET ||
        validated.GOOGLE_TOKEN_ENCRYPTION_KEY.trim() === validated.JWT_REFRESH_SECRET)
    ) {
      prodErrors.push(
        '  - GOOGLE_TOKEN_ENCRYPTION_KEY: dedicated key of at least 32 characters (distinct from JWT secrets) is required in production when Google Calendar OAuth is configured',
      );
    }
    const origins = (validated.FRONTEND_ORIGIN || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (
      origins.length === 0 ||
      origins.includes('*') ||
      origins.some((o) => !/^https:\/\/[^/\s]+$/i.test(o.replace(/\/+$/, '')))
    ) {
      prodErrors.push(
        '  - FRONTEND_ORIGIN: must specify explicit HTTPS origin(s) without "*" in production',
      );
    }
    if (prodErrors.length > 0) {
      throw new Error(`Invalid environment configuration:\n${prodErrors.join('\n')}`);
    }
  }

  return validated;
}
