import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CuratorAssignmentRole, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

/**
 * Central server-side ownership and role-capability enforcement service.
 * Invoked in BOTH guards and domain services (defense-in-depth against IDOR).
 *
 * Confirmed Business Rules:
 * - ADMIN: full read/write system access.
 * - PRIMARY CURATOR: full read/write access to actively assigned students.
 * - SECONDARY CURATOR: read-only / advisory access to actively assigned students.
 * - STUDENT: read/write access ONLY to their own permitted data.
 */
@Injectable()
export class OwnershipService {
  constructor(private readonly prisma: PrismaService) {}

  async getActiveCuratorAssignmentRole(
    curatorProfileId: string,
    studentId: string,
  ): Promise<CuratorAssignmentRole | null> {
    const activeAssignment =
      await this.prisma.curatorStudentAssignment.findFirst({
        where: {
          curatorId: curatorProfileId,
          studentId,
          isActive: true,
        },
        select: { assignmentRole: true },
      });
    return activeAssignment?.assignmentRole ?? null;
  }

  async canAccessStudent(
    actor: AuthenticatedUser,
    studentId: string,
  ): Promise<boolean> {
    return this.canReadStudent(actor, studentId);
  }

  async canReadStudent(
    actor: AuthenticatedUser,
    studentId: string,
  ): Promise<boolean> {
    if (actor.role === UserRole.ADMIN) {
      return true;
    }

    if (actor.role === UserRole.STUDENT) {
      return Boolean(
        actor.studentProfileId && actor.studentProfileId === studentId,
      );
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return false;
      const role = await this.getActiveCuratorAssignmentRole(
        actor.curatorProfileId,
        studentId,
      );
      return role !== null;
    }

    return false;
  }

  async canWriteStudent(
    actor: AuthenticatedUser,
    studentId: string,
    allowStudentSelf = false,
  ): Promise<boolean> {
    if (actor.role === UserRole.ADMIN) {
      return true;
    }

    if (actor.role === UserRole.STUDENT) {
      return (
        allowStudentSelf &&
        Boolean(actor.studentProfileId && actor.studentProfileId === studentId)
      );
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return false;
      const role = await this.getActiveCuratorAssignmentRole(
        actor.curatorProfileId,
        studentId,
      );
      return role === CuratorAssignmentRole.PRIMARY;
    }

    return false;
  }

  async assertCanAccessStudent(
    actor: AuthenticatedUser,
    studentId: string,
  ): Promise<void> {
    await this.assertCanReadStudent(actor, studentId);
  }

  async assertCanReadStudent(
    actor: AuthenticatedUser,
    studentId: string,
  ): Promise<void> {
    const allowed = await this.canReadStudent(actor, studentId);
    if (!allowed) {
      throw new ForbiddenException(
        'You do not have permission to access this student record.',
      );
    }
  }

  async assertCanWriteStudent(
    actor: AuthenticatedUser,
    studentId: string,
    allowStudentSelf = false,
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    if (actor.role === UserRole.STUDENT) {
      if (
        allowStudentSelf &&
        actor.studentProfileId &&
        actor.studentProfileId === studentId
      ) {
        return;
      }
      throw new ForbiddenException(
        'You do not have permission to modify this student record.',
      );
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        throw new ForbiddenException('Curator profile is not linked.');
      }
      const role = await this.getActiveCuratorAssignmentRole(
        actor.curatorProfileId,
        studentId,
      );
      if (role === CuratorAssignmentRole.PRIMARY) {
        return;
      }
      if (role === CuratorAssignmentRole.SECONDARY) {
        throw new ForbiddenException(
          'Secondary curators have read-only advisory access and cannot modify this student record.',
        );
      }
      throw new ForbiddenException(
        'You are not actively assigned to this student.',
      );
    }

    throw new ForbiddenException('Access denied.');
  }

  async assertCanAccessStaffOnlyStudentData(
    actor: AuthenticatedUser,
    studentId: string,
    writeRequired = false,
  ): Promise<void> {
    if (actor.role === UserRole.STUDENT) {
      throw new ForbiddenException(
        'This resource is restricted to Admin and assigned Curators.',
      );
    }
    if (writeRequired) {
      await this.assertCanWriteStudent(actor, studentId, false);
    } else {
      await this.assertCanReadStudent(actor, studentId);
    }
  }

  async assertCanAccessAssignment(
    actor: AuthenticatedUser,
    assignmentId: string,
    writeRequired = false,
  ): Promise<{ id: string; studentId: string; curatorId: string | null }> {
    const assignment = await this.prisma.studentAssignment.findUnique({
      where: { id: assignmentId },
      select: { id: true, studentId: true, curatorId: true },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment "${assignmentId}" not found.`);
    }

    if (writeRequired) {
      await this.assertCanWriteStudent(actor, assignment.studentId, false);
    } else {
      await this.assertCanReadStudent(actor, assignment.studentId);
    }

    return assignment;
  }

  assertCanAccessCurator(
    actor: AuthenticatedUser,
    curatorId: string,
  ): void {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    if (
      actor.role === UserRole.CURATOR &&
      actor.curatorProfileId &&
      actor.curatorProfileId === curatorId
    ) {
      return;
    }

    throw new ForbiddenException(
      'You do not have permission to access this curator profile.',
    );
  }
}
