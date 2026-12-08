import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { CuratorStatus, StudentStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'crypto';
import { CookieOptions, Response } from 'express';
import {
  AuthenticatedUser,
  JwtAccessPayload,
  JwtRefreshPayload,
} from '../../common/interfaces/authenticated-user.interface';
import { parseDurationToMs } from '../../common/utils/date-time.util';
import { PrismaService } from '../../prisma/prisma.service';
import { AUTH_COOKIE_NAMES } from './auth.constants';
import { UpdateMyPreferencesDto } from './dto/auth-actions.dto';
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async hashPassword(plainPassword: string): Promise<string> {
    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plainPassword: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plainPassword);
    } catch {
      return false;
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getAccessExpiresIn(): string {
    return this.configService.get<string>('JWT_ACCESS_EXPIRES_IN', '15m');
  }

  private getRefreshExpiresIn(): string {
    return this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');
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
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        curatorProfile: { select: { id: true, status: true, archivedAt: true } },
        studentProfile: { select: { id: true, status: true, archivedAt: true } },
      },
    });

    if (!user || !user.isActive || user.archivedAt || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (
      user.role === UserRole.CURATOR &&
      (!user.curatorProfile ||
        user.curatorProfile.archivedAt ||
        user.curatorProfile.status === CuratorStatus.INACTIVE)
    ) {
      throw new UnauthorizedException(
        'This curator account is deactivated. Contact the WISE Admin.',
      );
    }

    if (
      user.role === UserRole.STUDENT &&
      (!user.studentProfile ||
        user.studentProfile.archivedAt ||
        user.studentProfile.status === StudentStatus.ARCHIVED)
    ) {
      throw new UnauthorizedException(
        'This student account is archived. Contact the WISE Admin.',
      );
    }

    const passwordValid = await this.verifyPassword(
      user.passwordHash,
      dto.password,
    );
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      timezone: user.timezone,
      curatorProfileId: user.curatorProfile?.id ?? null,
      studentProfileId: user.studentProfile?.id ?? null,
    };

    const tokenId = randomUUID();
    const familyId = randomUUID();
    const refreshExpiresAt = new Date(
      Date.now() + parseDurationToMs(this.getRefreshExpiresIn()),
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
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: user.id,
          studentId: authUser.studentProfileId,
          curatorId: authUser.curatorProfileId,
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

    if (storedToken.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token has expired.');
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
      studentProfileId: user.studentProfile?.id ?? null,
    };

    const nextTokenId = randomUUID();
    const nextExpiresAt = new Date(
      Date.now() + parseDurationToMs(this.getRefreshExpiresIn()),
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(authUser),
      this.signRefreshToken(user.id, nextTokenId, storedToken.familyId),
    ]);

    const nextTokenHash = this.hashToken(refreshToken);

    const rotated = await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: nextTokenId,
          userId: user.id,
          tokenHash: nextTokenHash,
          familyId: storedToken.familyId,
          expiresAt: nextExpiresAt,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      // Atomic conditional revoke prevents concurrent double-rotation race (TOCTOU)
      const claimed = await tx.refreshToken.updateMany({
        where: { id: storedToken.id, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: 'ROTATED',
          replacedByTokenId: nextTokenId,
        },
      });
      if (claimed.count !== 1) {
        // Concurrent reuse detected — revoke entire family outside rolled-back tx
        return false;
      }
      return true;
    });

    if (!rotated) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: storedToken.familyId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedReason: 'TOKEN_REUSE_DETECTED',
        },
      });
      throw new UnauthorizedException('Session revoked due to token reuse.');
    }

    return {
      user: authUser,
      tokens: { accessToken, refreshToken },
    };
  }

  async logout(rawRefreshToken: string | undefined, userId?: string): Promise<void> {
    if (!rawRefreshToken) {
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
        curatorProfile: {
          select: {
            id: true,
            specialization: true,
            region: true,
            capacity: true,
            status: true,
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
      studentProfileId: user.studentProfile?.id ?? null,
    };
  }

  async updateMyPreferences(userId: string, dto: UpdateMyPreferencesDto) {
    const data: { locale?: UpdateMyPreferencesDto['locale']; timezone?: string } = {};
    if (dto.locale !== undefined) data.locale = dto.locale;
    if (dto.timezone !== undefined && dto.timezone.trim()) {
      data.timezone = dto.timezone.trim();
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
