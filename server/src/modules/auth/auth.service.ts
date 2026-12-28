import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { CuratorStatus, MentorStatus, StudentStatus, UserRole } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { CookieOptions, Response } from 'express';
import {
  AuthenticatedUser,
  JwtAccessPayload,
  JwtRefreshPayload,
} from '../../common/interfaces/authenticated-user.interface';
import { SecurityRateLimiter } from '../../common/security/security-rate-limiter.service';
import {
  isValidIanaTimezone,
  parseDurationToMs,
} from '../../common/utils/date-time.util';
import {
  hashPasswordArgon2id,
  verifyPasswordArgon2id,
} from '../../common/utils/password-hash.util';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from '../presence/presence.service';
import { AUTH_COOKIE_NAMES } from './auth.constants';
import {
  ChangePasswordDto,
  UpdateMyPreferencesDto,
} from './dto/auth-actions.dto';
import { LoginDto } from './dto/login.dto';

export interface AuthRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface IssuedAuthTokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private dummyPasswordHashPromise: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly rateLimiter?: SecurityRateLimiter,
    @Optional() private readonly presenceService?: PresenceService,
  ) {}

  private getDummyPasswordHash(): Promise<string> {
    if (!this.dummyPasswordHashPromise) {
      this.dummyPasswordHashPromise = hashPasswordArgon2id(
        `dummy-constant-time-${randomUUID()}`,
      );
    }
    return this.dummyPasswordHashPromise;
  }

  async hashPassword(plainPassword: string): Promise<string> {
    return hashPasswordArgon2id(plainPassword);
  }

  async verifyPassword(hash: string, plainPassword: string): Promise<boolean> {
    return verifyPasswordArgon2id(hash, plainPassword);
  }

  private async recordFailedLoginAttempt(
    email: string,
    userId: string | null,
    reason: string,
    meta: AuthRequestMeta,
  ): Promise<void> {
    const emailHashPrefix = createHash('sha256')
      .update(email)
      .digest('hex')
      .slice(0, 12);

    try {
      await this.prisma.activityLog.create({
        data: {
          actorUserId: userId,
          category: 'security',
          actionType: 'LOGIN_FAILED',
          actionDescription: `Failed authentication attempt (${reason})`,
          entityType: 'user',
          entityId: userId,
          ipAddress: meta.ipAddress ?? null,
          metadata: {
            emailSha256Prefix: emailHashPrefix,
            reason,
            userAgent: meta.userAgent ? meta.userAgent.slice(0, 200) : null,
          },
        },
      });
    } catch (err) {
      this.logger.warn(
        `Unable to record LOGIN_FAILED audit event: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getAccessExpiresIn(): string {
    return this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '30m');
  }

  private getRefreshExpiresIn(): string {
    return this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '30d');
  }

  private getSessionMaxLifetime(): string {
    return this.configService.get<string>('SESSION_MAX_LIFETIME', '90d');
  }

  private getCookieBaseOptions(): CookieOptions {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const sameSite = this.configService.get<'lax' | 'strict' | 'none'>(
      'COOKIE_SAME_SITE',
      'lax',
    );
    const configuredSecure = this.configService.get<boolean>(
      'COOKIE_SECURE',
      false,
    );
    // Browsers reject SameSite=None without Secure; production HTTPS cookies also default to Secure
    const secure = Boolean(
      configuredSecure || sameSite === 'none' || nodeEnv === 'production',
    );
    const domain = (
      this.configService.get<string>('COOKIE_DOMAIN') || ''
    ).trim();

    return {
      httpOnly: true,
      secure,
      sameSite,
      path: '/',
      ...(domain.length > 0 ? { domain } : {}),
    };
  }

  setAuthCookies(res: Response, tokens: IssuedAuthTokens): void {
    const baseOptions = this.getCookieBaseOptions();
    const accessMaxAge = parseDurationToMs(this.getAccessExpiresIn());
    const refreshMaxAge = parseDurationToMs(this.getRefreshExpiresIn());

    res.cookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, tokens.accessToken, {
      ...baseOptions,
      maxAge: accessMaxAge,
    });

    res.cookie(AUTH_COOKIE_NAMES.REFRESH_TOKEN, tokens.refreshToken, {
      ...baseOptions,
      maxAge: refreshMaxAge,
    });
  }

  clearAuthCookies(res: Response): void {
    const baseOptions = this.getCookieBaseOptions();
    res.clearCookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, baseOptions);
    res.clearCookie(AUTH_COOKIE_NAMES.REFRESH_TOKEN, baseOptions);
  }

  private async signAccessToken(user: AuthenticatedUser): Promise<string> {
    const payload: JwtAccessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      curatorProfileId: user.curatorProfileId,
      mentorProfileId: user.mentorProfileId ?? null,
      studentProfileId: user.studentProfileId,
      type: 'access',
    };

    return this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.getAccessExpiresIn() as `${number}${'s' | 'm' | 'h' | 'd'}`,
    });
  }

  private async signRefreshToken(
    userId: string,
    tokenId: string,
    familyId: string,
  ): Promise<string> {
    const payload: JwtRefreshPayload = {
      sub: userId,
      tokenId,
      familyId,
      type: 'refresh',
    };

    return this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.getRefreshExpiresIn() as `${number}${'s' | 'm' | 'h' | 'd'}`,
    });
  }

  async login(
    dto: LoginDto,
    meta: AuthRequestMeta,
  ): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const acctThrottleKey = `login:acct:${createHash('sha256').update(normalizedEmail).digest('hex')}`;
    const rateLimitDisabled = process.env.RATE_LIMIT_DISABLED === 'true';

    if (!rateLimitDisabled && this.rateLimiter) {
      const preCheck = await this.rateLimiter.isBlocked(
        acctThrottleKey,
        10,
        15 * 60 * 1000,
      );
      if (!preCheck.allowed) {
        await this.recordFailedLoginAttempt(
          normalizedEmail,
          null,
          'ACCOUNT_THROTTLED',
          meta,
        );
        throw new HttpException(
          'Too many failed login attempts. Please wait a few minutes and try again.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        curatorProfile: { select: { id: true, status: true, archivedAt: true } },
        mentorProfile: { select: { id: true, status: true, archivedAt: true } },
        studentProfile: { select: { id: true, status: true, archivedAt: true } },
      },
    });

    // Always run Argon2id verification before checking account state to prevent timing oracles and role/status enumeration
    const hashToVerify =
      user?.passwordHash || (await this.getDummyPasswordHash());
    const passwordValid = await this.verifyPassword(hashToVerify, dto.password);

    const accountInactive =
      !user ||
      !user.isActive ||
      Boolean(user.archivedAt) ||
      !user.passwordHash ||
      (user.role === UserRole.CURATOR &&
        (!user.curatorProfile ||
          Boolean(user.curatorProfile.archivedAt) ||
          user.curatorProfile.status === CuratorStatus.INACTIVE)) ||
      (user.role === UserRole.MENTOR &&
        (!user.mentorProfile ||
          Boolean(user.mentorProfile.archivedAt) ||
          user.mentorProfile.status === MentorStatus.INACTIVE)) ||
      (user.role === UserRole.STUDENT &&
        (!user.studentProfile ||
          Boolean(user.studentProfile.archivedAt) ||
          user.studentProfile.status === StudentStatus.ARCHIVED));

    if (!passwordValid || accountInactive) {
      if (!rateLimitDisabled && this.rateLimiter) {
        const decision = await this.rateLimiter.consume(
          acctThrottleKey,
          10,
          15 * 60 * 1000,
        );
        if (!decision.allowed) {
          await this.recordFailedLoginAttempt(
            normalizedEmail,
            user?.id ?? null,
            'ACCOUNT_THROTTLED',
            meta,
          );
          throw new HttpException(
            'Too many failed login attempts. Please wait a few minutes and try again.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }

      await this.recordFailedLoginAttempt(
        normalizedEmail,
        user?.id ?? null,
        !user ? 'UNKNOWN_EMAIL' : !passwordValid ? 'INVALID_PASSWORD' : 'ACCOUNT_DISABLED',
        meta,
      );
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!rateLimitDisabled && this.rateLimiter) {
      await this.rateLimiter.reset(acctThrottleKey);
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      timezone: user.timezone,
      curatorProfileId: user.curatorProfile?.id ?? null,
      curatorStatus: user.curatorProfile?.status ?? null,
      mentorProfileId: user.mentorProfile?.id ?? null,
      mentorStatus: user.mentorProfile?.status ?? null,
      studentProfileId: user.studentProfile?.id ?? null,
    };

    const now = new Date();
    const tokenId = randomUUID();
    const familyId = randomUUID();
    const refreshTtlMs = parseDurationToMs(this.getRefreshExpiresIn());
    const maxLifetimeMs = parseDurationToMs(this.getSessionMaxLifetime());
    const refreshExpiresAt = new Date(
      now.getTime() + Math.min(refreshTtlMs, maxLifetimeMs),
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(authUser),
      this.signRefreshToken(user.id, tokenId, familyId),
    ]);

    const tokenHash = this.hashToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: tokenId,
          userId: user.id,
          tokenHash,
          familyId,
          expiresAt: refreshExpiresAt,
          sessionStartedAt: now,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now, lastSeenAt: now },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: user.id,
          studentId: authUser.studentProfileId,
          curatorId: authUser.curatorProfileId,
          mentorId: authUser.mentorProfileId ?? null,
          category: 'auth',
          actionType: 'USER_LOGIN',
          actionDescription: `${user.fullName} signed in`,
          entityType: 'user',
          entityId: user.id,
          ipAddress: meta.ipAddress,
        },
      });
    });

    return {
      user: authUser,
      tokens: { accessToken, refreshToken },
    };
  }

  async refreshTokens(
    rawRefreshToken: string,
    meta: AuthRequestMeta,
  ): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is required.');
    }

    let payload: JwtRefreshPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtRefreshPayload>(
        rawRefreshToken,
        {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        },
      );
    } catch {
      throw new UnauthorizedException('Refresh token is invalid or expired.');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid refresh token payload.');
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            curatorProfile: { select: { id: true, status: true, archivedAt: true } },
            mentorProfile: { select: { id: true, status: true, archivedAt: true } },
            studentProfile: { select: { id: true, status: true, archivedAt: true } },
          },
        },
      },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Refresh session not found.');
    }

    // Reuse detection: if a previously rotated token is replayed, revoke the entire family
    if (storedToken.revokedAt) {
      if (storedToken.revokedReason === 'ROTATED') {
        this.logger.warn(
          `Refresh token reuse detected for user ${storedToken.userId} (family ${storedToken.familyId}). Revoking token family.`,
        );
        await this.prisma.refreshToken.updateMany({
          where: {
            familyId: storedToken.familyId,
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
            revokedReason: 'TOKEN_REUSE_DETECTED',
          },
        });
        throw new UnauthorizedException('Session revoked due to token reuse.');
      }
      throw new UnauthorizedException('Refresh session has been revoked.');
    }

    const now = new Date();
    if (storedToken.expiresAt <= now) {
      throw new UnauthorizedException('Refresh token has expired.');
    }

    const maxLifetimeMs = parseDurationToMs(this.getSessionMaxLifetime());
    const sessionCapMs = storedToken.sessionStartedAt.getTime() + maxLifetimeMs;
    if (now.getTime() >= sessionCapMs) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: storedToken.familyId, revokedAt: null },
        data: {
          revokedAt: now,
          revokedReason: 'SESSION_MAX_LIFETIME_EXCEEDED',
        },
      });
      throw new UnauthorizedException(
        'Session maximum lifetime reached. Please sign in again.',
      );
    }

    const user = storedToken.user;
    if (!user.isActive || user.archivedAt || !user.passwordHash) {
      throw new UnauthorizedException('Account is inactive or archived.');
    }

    if (
      user.role === UserRole.CURATOR &&
      (!user.curatorProfile ||
        user.curatorProfile.archivedAt ||
        user.curatorProfile.status === CuratorStatus.INACTIVE)
    ) {
      throw new UnauthorizedException('Curator account is inactive or archived.');
    }

    if (
      user.role === UserRole.MENTOR &&
      (!user.mentorProfile ||
        user.mentorProfile.archivedAt ||
        user.mentorProfile.status === MentorStatus.INACTIVE)
    ) {
      throw new UnauthorizedException('Mentor account is inactive or archived.');
    }

    if (
      user.role === UserRole.STUDENT &&
      (!user.studentProfile ||
        user.studentProfile.archivedAt ||
        user.studentProfile.status === StudentStatus.ARCHIVED)
    ) {
      throw new UnauthorizedException('Student account is archived.');
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      timezone: user.timezone,
      curatorProfileId: user.curatorProfile?.id ?? null,
      curatorStatus: user.curatorProfile?.status ?? null,
      mentorProfileId: user.mentorProfile?.id ?? null,
      mentorStatus: user.mentorProfile?.status ?? null,
      studentProfileId: user.studentProfile?.id ?? null,
    };

    const nextTokenId = randomUUID();
    const refreshTtlMs = parseDurationToMs(this.getRefreshExpiresIn());
    const nextExpiresAt = new Date(
      Math.min(now.getTime() + refreshTtlMs, sessionCapMs),
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(authUser),
      this.signRefreshToken(user.id, nextTokenId, storedToken.familyId),
    ]);

    const nextTokenHash = this.hashToken(refreshToken);

    class TokenReuseDetectedError extends Error {}

    try {
      await this.prisma.$transaction(async (tx) => {
        // 1. Atomic conditional revoke first so concurrent double-rotation fails cleanly
        const claimed = await tx.refreshToken.updateMany({
          where: { id: storedToken.id, revokedAt: null },
          data: {
            revokedAt: now,
            revokedReason: 'ROTATED',
          },
        });
        if (claimed.count !== 1) {
          throw new TokenReuseDetectedError('TOKEN_REUSE_DETECTED');
        }

        // 2. Insert replacement token before linking replacedByTokenId (satisfies FK constraint)
        await tx.refreshToken.create({
          data: {
            id: nextTokenId,
            userId: user.id,
            tokenHash: nextTokenHash,
            familyId: storedToken.familyId,
            expiresAt: nextExpiresAt,
            sessionStartedAt: storedToken.sessionStartedAt,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
        });

        await tx.refreshToken.update({
          where: { id: storedToken.id },
          data: { replacedByTokenId: nextTokenId },
        });
      });
    } catch (err) {
      if (err instanceof TokenReuseDetectedError) {
        await this.prisma.refreshToken.updateMany({
          where: { familyId: storedToken.familyId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokedReason: 'TOKEN_REUSE_DETECTED',
          },
        });
        throw new UnauthorizedException('Session revoked due to token reuse.');
      }
      throw err;
    }

    return {
      user: authUser,
      tokens: { accessToken, refreshToken },
    };
  }

  async logout(rawRefreshToken: string | undefined, userId?: string): Promise<void> {
    if (userId && this.presenceService) {
      await this.presenceService.markOffline(userId);
    }

    if (!rawRefreshToken) {
      if (userId) {
        await this.prisma.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokedReason: 'USER_LOGOUT_ALL',
          },
        });
      }
      return;
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { id: true, familyId: true, userId: true },
    });

    if (!existing) {
      return;
    }

    if (userId && existing.userId !== userId) {
      return;
    }

    await this.prisma.refreshToken.updateMany({
      where: {
        familyId: existing.familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: 'USER_LOGOUT',
      },
    });
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    meta: AuthRequestMeta,
  ): Promise<{ tokens: IssuedAuthTokens }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        curatorProfile: { select: { id: true, status: true } },
        mentorProfile: { select: { id: true, status: true } },
        studentProfile: { select: { id: true } },
      },
    });
    if (!user || !user.passwordHash || !user.isActive || user.archivedAt) {
      throw new UnauthorizedException('User account is not active.');
    }

    const currentValid = await this.verifyPassword(
      user.passwordHash,
      dto.currentPassword,
    );
    if (!currentValid) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'New password must be different from your current password.',
      );
    }

    const newPasswordHash = await this.hashPassword(dto.newPassword);
    const now = new Date();
    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      timezone: user.timezone,
      curatorProfileId: user.curatorProfile?.id ?? null,
      curatorStatus: user.curatorProfile?.status ?? null,
      mentorProfileId: user.mentorProfile?.id ?? null,
      mentorStatus: user.mentorProfile?.status ?? null,
      studentProfileId: user.studentProfile?.id ?? null,
    };

    const tokenId = randomUUID();
    const familyId = randomUUID();
    const refreshTtlMs = parseDurationToMs(this.getRefreshExpiresIn());
    const maxLifetimeMs = parseDurationToMs(this.getSessionMaxLifetime());
    const refreshExpiresAt = new Date(
      now.getTime() + Math.min(refreshTtlMs, maxLifetimeMs),
    );
    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(authUser),
      this.signRefreshToken(user.id, tokenId, familyId),
    ]);
    const tokenHash = this.hashToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'PASSWORD_CHANGED' },
      });

      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newPasswordHash,
          encryptedGeneratedPassword: null,
        },
      });

      await tx.refreshToken.create({
        data: {
          id: tokenId,
          userId: user.id,
          tokenHash,
          familyId,
          expiresAt: refreshExpiresAt,
          sessionStartedAt: now,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: user.id,
          studentId: authUser.studentProfileId,
          curatorId: authUser.curatorProfileId,
          mentorId: authUser.mentorProfileId ?? null,
          category: 'security',
          actionType: 'PASSWORD_CHANGED',
          actionDescription: `${user.fullName} changed their password`,
          entityType: 'user',
          entityId: user.id,
          ipAddress: meta.ipAddress,
        },
      });
    });

    return { tokens: { accessToken, refreshToken } };
  }

  async getCurrentUserProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        fullName: true,
        initials: true,
        photoUrl: true,
        phone: true,
        locale: true,
        timezone: true,
        isActive: true,
        lastLoginAt: true,
        lastSeenAt: true,
        curatorProfile: {
          select: {
            id: true,
            specialization: true,
            region: true,
            capacity: true,
            status: true,
            activatedAt: true,
          },
        },
        mentorProfile: {
          select: {
            id: true,
            specialization: true,
            region: true,
            capacity: true,
            status: true,
            activatedAt: true,
          },
        },
        studentProfile: {
          select: {
            id: true,
            status: true,
            cachedProgressPercent: true,
            admissionCycleId: true,
          },
        },
        notificationPreference: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }

    return {
      ...user,
      curatorProfileId: user.curatorProfile?.id ?? null,
      curatorStatus: user.curatorProfile?.status ?? null,
      mentorProfileId: user.mentorProfile?.id ?? null,
      mentorStatus: user.mentorProfile?.status ?? null,
      studentProfileId: user.studentProfile?.id ?? null,
    };
  }

  async updateMyPreferences(userId: string, dto: UpdateMyPreferencesDto) {
    const data: { locale?: UpdateMyPreferencesDto['locale']; timezone?: string } = {};
    if (dto.locale !== undefined) data.locale = dto.locale;
    if (dto.timezone !== undefined) {
      const trimmedTz = dto.timezone.trim();
      if (trimmedTz) {
        if (!isValidIanaTimezone(trimmedTz)) {
          throw new BadRequestException(`Invalid IANA timezone "${trimmedTz}".`);
        }
        data.timezone = trimmedTz;
      }
    }
    if (Object.keys(data).length > 0) {
      await this.prisma.user.update({
        where: { id: userId },
        data,
      });
    }
    return this.getCurrentUserProfile(userId);
  }
}
