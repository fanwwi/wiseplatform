import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CuratorAssignmentRole, MentorStatus, UserRole } from '@prisma/client';
import { ALLOW_PENDING_CURATOR_KEY } from '../../common/decorators/allow-pending-curator.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OwnershipService } from '../../common/services/ownership.service';

describe('MENTOR Role — Guards & OwnershipService Unit Tests', () => {
  describe('RolesGuard pending mentor enforcement', () => {
    it('blocks PENDING mentors on standard routes and allows @AllowPendingCurator routes', () => {
      const reflector = new Reflector();
      const guard = new RolesGuard(reflector);
      const getAllAndOverrideSpy = jest.spyOn(reflector, 'getAllAndOverride');

      const makeCtx = (user: any, requiredRoles: UserRole[], allowPending = false) => {
        getAllAndOverrideSpy.mockImplementation((key: unknown) => {
          if (key === ROLES_KEY) return requiredRoles;
          if (key === ALLOW_PENDING_CURATOR_KEY) return allowPending;
          return undefined;
        });
        return {
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({ getRequest: () => ({ user }) }),
        } as unknown as ExecutionContext;
      };

      const pendingMentor = {
        id: 'u-m1',
        role: UserRole.MENTOR,
        mentorProfileId: 'm-1',
        mentorStatus: MentorStatus.PENDING,
      };
      const activeMentor = {
        id: 'u-m1',
        role: UserRole.MENTOR,
        mentorProfileId: 'm-1',
        mentorStatus: MentorStatus.ACTIVE,
      };

      expect(() =>
        guard.canActivate(makeCtx(pendingMentor, [UserRole.MENTOR], false)),
      ).toThrow(ForbiddenException);

      expect(
        guard.canActivate(makeCtx(pendingMentor, [UserRole.MENTOR], true)),
      ).toBe(true);

      expect(
        guard.canActivate(makeCtx(activeMentor, [UserRole.MENTOR], false)),
      ).toBe(true);

      expect(() =>
        guard.canActivate(makeCtx(activeMentor, [UserRole.ADMIN], false)),
      ).toThrow(ForbiddenException);
    });
  });

  describe('OwnershipService independent Mentor & Curator scoping', () => {
    function makeOwnership() {
      const prisma: any = {
        curatorStudentAssignment: {
          findFirst: jest.fn(async ({ where }: any) => {
            if (where.curatorId === 'cur-1' && where.studentId === 'stu-1' && where.isActive) {
              return { assignmentRole: CuratorAssignmentRole.PRIMARY };
            }
            return null;
          }),
          findMany: jest.fn(async () => [{ studentId: 'stu-1' }]),
        },
        mentorStudentAssignment: {
          findFirst: jest.fn(async ({ where }: any) => {
            if (where.mentorId === 'men-1' && where.studentId === 'stu-1' && where.isActive) {
              return { id: 'msa-1' };
            }
            return null;
          }),
          findMany: jest.fn(async ({ where }: any) =>
            where.mentorId === 'men-1' ? [{ studentId: 'stu-1' }] : [],
          ),
          count: jest.fn(async ({ where }: any) =>
            where.mentorId === 'men-1' ? 1 : 0,
          ),
        },
      };
      return new OwnershipService(prisma);
    }

    it('allows assigned Mentor to read/write assigned student, denies unassigned student, and preserves Curator access', async () => {
      const ownership = makeOwnership();
      const mentor1: any = { id: 'u-m1', role: UserRole.MENTOR, mentorProfileId: 'men-1' };
      const mentor2: any = { id: 'u-m2', role: UserRole.MENTOR, mentorProfileId: 'men-2' };
      const curator1: any = { id: 'u-c1', role: UserRole.CURATOR, curatorProfileId: 'cur-1' };

      expect(await ownership.canReadStudent(mentor1, 'stu-1')).toBe(true);
      expect(await ownership.canWriteStudent(mentor1, 'stu-1', false)).toBe(true);

      expect(await ownership.canReadStudent(mentor1, 'stu-2')).toBe(false);
      await expect(ownership.assertCanWriteStudent(mentor1, 'stu-2', false)).rejects.toThrow(
        ForbiddenException,
      );

      expect(await ownership.canReadStudent(mentor2, 'stu-1')).toBe(false);
      await expect(ownership.assertCanReadStudent(mentor2, 'stu-1')).rejects.toThrow(
        ForbiddenException,
      );

      // Curator access remains intact simultaneously
      expect(await ownership.canReadStudent(curator1, 'stu-1')).toBe(true);
      expect(await ownership.canWriteStudent(curator1, 'stu-1', false)).toBe(true);

      // Mentor profile self-access guard
      expect(() => ownership.assertCanAccessMentor(mentor1, 'men-1')).not.toThrow();
      expect(() => ownership.assertCanAccessMentor(mentor1, 'men-2')).toThrow(
        ForbiddenException,
      );
    });
  });
});
