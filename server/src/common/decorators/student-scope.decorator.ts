import { SetMetadata } from '@nestjs/common';

export const STUDENT_PARAM_KEY = 'studentParamKey';
export const STUDENT_ACCESS_MODE_KEY = 'studentAccessModeKey';

export type StudentAccessMode =
  | 'read'
  | 'write'
  | 'write-or-self'
  | 'staff-read'
  | 'staff-write';

/**
 * Marks a route parameter (default: 'studentId') for server-side student
 * ownership enforcement via StudentOwnershipGuard.
 */
export const StudentScopeParam = (
  paramName = 'studentId',
  mode: StudentAccessMode = 'read',
) => {
  return (
    target: object,
    propertyKey?: string | symbol,
    descriptor?: PropertyDescriptor,
  ) => {
    if (propertyKey !== undefined && descriptor !== undefined) {
      SetMetadata(STUDENT_PARAM_KEY, paramName)(target, propertyKey, descriptor);
      SetMetadata(STUDENT_ACCESS_MODE_KEY, mode)(target, propertyKey, descriptor);
    } else {
      SetMetadata(STUDENT_PARAM_KEY, paramName)(target as never);
      SetMetadata(STUDENT_ACCESS_MODE_KEY, mode)(target as never);
    }
  };
};
