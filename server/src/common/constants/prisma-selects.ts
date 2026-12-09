import { Prisma } from '@prisma/client';

/**
 * Safe public user field projections — never expose `passwordHash`.
 */
export const SAFE_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  photoUrl: true,
  initials: true,
  timezone: true,
  isActive: true,
  lastLoginAt: true,
} satisfies Prisma.UserSelect;

export const BRIEF_USER_SELECT = {
  id: true,
  fullName: true,
  role: true,
  initials: true,
} satisfies Prisma.UserSelect;
