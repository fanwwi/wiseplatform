import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { CuratorStatus, MentorStatus, StudentStatus, UserRole } from '@prisma/client';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  AuthenticatedUser,
  JwtAccessPayload,
} from '../../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../../prisma/prisma.service';
import { AUTH_COOKIE_NAMES } from '../auth.constants';

function extractAccessTokenFromCookieOrHeader(req: Request): string | null {
  const cookieToken = req?.cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: extractAccessTokenFromCookieOrHeader,
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtAccessPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid access token type.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        fullName: true,
        timezone: true,
        isActive: true,
        archivedAt: true,
        curatorProfile: { select: { id: true, status: true, archivedAt: true } },
        mentorProfile: { select: { id: true, status: true, archivedAt: true } },
        studentProfile: { select: { id: true, status: true, archivedAt: true } },
      },
    });

    if (!user || !user.isActive || user.archivedAt) {
      throw new UnauthorizedException('Account is inactive or unavailable.');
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
      throw new UnauthorizedException('Student account is archived or unavailable.');
    }

    return {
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
  }
}
