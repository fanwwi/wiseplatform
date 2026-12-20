import { CuratorStatus, MentorStatus, UserRole } from '@prisma/client';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  timezone: string;
  curatorProfileId: string | null;
  curatorStatus?: CuratorStatus | null;
  mentorProfileId?: string | null;
  mentorStatus?: MentorStatus | null;
  studentProfileId: string | null;
}

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: UserRole;
  curatorProfileId: string | null;
  mentorProfileId?: string | null;
  studentProfileId: string | null;
  type: 'access';
}

export interface JwtRefreshPayload {
  sub: string;
  tokenId: string;
  familyId: string;
  type: 'refresh';
}
