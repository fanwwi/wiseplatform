import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { SupportedLocale, UserRole } from '@prisma/client';
import { AuthService } from './auth.service';

describe('AuthService.updateMyPreferences — Account Timezone Updates', () => {
  const createService = () => {
    const users = new Map<string, any>([
      [
        'u-admin',
        {
          id: 'u-admin',
          email: 'admin@wise.edu',
          role: UserRole.ADMIN,
          fullName: 'Admin User',
          initials: 'AU',
          photoUrl: null,
          phone: null,
          locale: SupportedLocale.EN,
          timezone: 'Asia/Bishkek',
          isActive: true,
          lastLoginAt: null,
          lastSeenAt: null,
          curatorProfile: null,
          mentorProfile: null,
          studentProfile: null,
          notificationPreference: null,
        },
      ],
      [
        'u-curator',
        {
          id: 'u-curator',
          email: 'curator@wise.edu',
          role: UserRole.CURATOR,
          fullName: 'Curator User',
          initials: 'CU',
          photoUrl: null,
          phone: null,
          locale: SupportedLocale.RU,
          timezone: 'UTC',
          isActive: true,
          lastLoginAt: null,
          lastSeenAt: null,
          curatorProfile: { id: 'cp-1', status: 'ACTIVE' },
          mentorProfile: null,
          studentProfile: null,
          notificationPreference: null,
        },
      ],
      [
        'u-mentor',
        {
          id: 'u-mentor',
          email: 'mentor@wise.edu',
          role: UserRole.MENTOR,
          fullName: 'Mentor User',
          initials: 'MU',
          photoUrl: null,
          phone: null,
          locale: SupportedLocale.EN,
          timezone: 'UTC',
          isActive: true,
          lastLoginAt: null,
          lastSeenAt: null,
          curatorProfile: null,
          mentorProfile: { id: 'mp-1', status: 'ACTIVE' },
          studentProfile: null,
          notificationPreference: null,
        },
      ],
      [
        'u-student',
        {
          id: 'u-student',
          email: 'student@wise.edu',
          role: UserRole.STUDENT,
          fullName: 'Student User',
          initials: 'SU',
          photoUrl: null,
          phone: null,
          locale: SupportedLocale.EN,
          timezone: 'UTC',
          isActive: true,
          lastLoginAt: null,
          lastSeenAt: null,
          curatorProfile: null,
          mentorProfile: null,
          studentProfile: { id: 'sp-1', status: 'ACTIVE' },
          notificationPreference: null,
        },
      ],
    ]);

    const prismaMock: any = {
      user: {
        update: jest.fn(async ({ where, data }) => {
          const existing = users.get(where.id);
          const updated = { ...existing, ...data };
          users.set(where.id, updated);
          return updated;
        }),
        findUnique: jest.fn(async ({ where }) => users.get(where.id) ?? null),
      },
    };

    const service = new AuthService(
      prismaMock,
      {} as JwtService,
      { get: jest.fn(), getOrThrow: jest.fn() } as unknown as ConfigService,
    );

    return { service, prismaMock };
  };

  it('allows ADMIN, CURATOR, MENTOR, and STUDENT to save valid curated IANA timezones', async () => {
    const { service } = createService();

    const adminRes = await service.updateMyPreferences('u-admin', {
      timezone: 'Asia/Bishkek',
    });
    expect(adminRes.timezone).toBe('Asia/Bishkek');

    const curatorRes = await service.updateMyPreferences('u-curator', {
      timezone: 'Asia/Almaty',
    });
    expect(curatorRes.timezone).toBe('Asia/Almaty');

    const mentorRes = await service.updateMyPreferences('u-mentor', {
      timezone: 'America/Chicago',
    });
    expect(mentorRes.timezone).toBe('America/Chicago');

    const studentRes = await service.updateMyPreferences('u-student', {
      timezone: 'America/New_York',
    });
    expect(studentRes.timezone).toBe('America/New_York');
  });

  it('rejects invalid IANA timezone strings with BadRequestException', async () => {
    const { service, prismaMock } = createService();

    await expect(
      service.updateMyPreferences('u-student', {
        timezone: 'Mars/Olympus_Mons',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});
