import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CuratorAssignmentRole, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import {
  evaluateAssignmentManagementAccess,
  resolveAssignmentOwnerRole,
} from '../utils/overdue.util';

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

  async getAssignedStudentRoleMap(
    curatorProfileId: string,
  ): Promise<Map<string, CuratorAssignmentRole>> {
    const rows = await this.prisma.curatorStudentAssignment.findMany({
      where: {
        curatorId: curatorProfileId,
        isActive: true,
      },
      select: { studentId: true, assignmentRole: true },
    });
    const map = new Map<string, CuratorAssignmentRole>();
    for (const row of rows) {
      map.set(row.studentId, row.assignmentRole);
    }
    return map;
  }

  async getAssignedStudentIds(
    curatorProfileId: string,
    primaryOnly = false,
  ): Promise<string[]> {
    const rows = await this.prisma.curatorStudentAssignment.findMany({
      where: {
        curatorId: curatorProfileId,
        isActive: true,
        ...(primaryOnly ? { assignmentRole: CuratorAssignmentRole.PRIMARY } : {}),
      },
      select: { studentId: true },
    });
    return rows.map((row) => row.studentId);
  }

  async hasActiveMentorAssignment(
    mentorProfileId: string,
    studentId: string,
  ): Promise<boolean> {
    const activeAssignment =
      await this.prisma.mentorStudentAssignment.findFirst({
        where: {
          mentorId: mentorProfileId,
          studentId,
          isActive: true,
        },
        select: { id: true },
      });
    return Boolean(activeAssignment);
  }

  async getMentorAssignedStudentIds(
    mentorProfileId: string,
  ): Promise<string[]> {
    const rows = await this.prisma.mentorStudentAssignment.findMany({
      where: {
        mentorId: mentorProfileId,
        isActive: true,
      },
      select: { studentId: true },
    });
    return rows.map((row) => row.studentId);
  }

  async getAccessibleStudentIds(
    actor: AuthenticatedUser,
    writeOnly = false,
  ): Promise<string[]> {
    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) return [];
      return this.getAssignedStudentIds(actor.curatorProfileId, writeOnly);
    }
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) return [];
      return this.getMentorAssignedStudentIds(actor.mentorProfileId);
    }
    if (actor.role === UserRole.STUDENT) {
      return actor.studentProfileId ? [actor.studentProfileId] : [];
    }
    return [];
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

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) return false;
      return this.hasActiveMentorAssignment(actor.mentorProfileId, studentId);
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

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) return false;
      return this.hasActiveMentorAssignment(actor.mentorProfileId, studentId);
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

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException('Mentor profile is not linked.');
      }
      const assigned = await this.hasActiveMentorAssignment(
        actor.mentorProfileId,
        studentId,
      );
      if (assigned) {
        return;
      }
      throw new ForbiddenException(
        'You are not actively assigned as a mentor to this student.',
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
    options?: { allowStudentSelf?: boolean; allowArchived?: boolean },
  ): Promise<{
    id: string;
    studentId: string;
    curatorId: string | null;
    mentorId: string | null;
    assignedById: string;
    creatorRole: UserRole;
    responsibleReviewerId: string | null;
    isAdminOverride: boolean;
    archivedAt: Date | null;
  }> {
    const assignment = await this.prisma.studentAssignment.findUnique({
      where: { id: assignmentId },
      select: {
        id: true,
        studentId: true,
        curatorId: true,
        mentorId: true,
        assignedById: true,
        creatorRole: true,
        responsibleReviewerId: true,
        archivedAt: true,
        assignedBy: { select: { id: true, role: true } },
      },
    });

    if (!assignment) {
      throw new NotFoundException(`Assignment "${assignmentId}" not found.`);
    }

    const ownerRole = resolveAssignmentOwnerRole(assignment);
    let isAdminOverride = false;

    if (writeRequired) {
      if (actor.role === UserRole.STUDENT) {
        await this.assertCanWriteStudent(
          actor,
          assignment.studentId,
          Boolean(options?.allowStudentSelf),
        );
      } else {
        await this.assertCanWriteStudent(actor, assignment.studentId, false);
        const curatorRole =
          actor.role === UserRole.CURATOR && actor.curatorProfileId
            ? await this.getActiveCuratorAssignmentRole(
                actor.curatorProfileId,
                assignment.studentId,
              )
            : null;
        const isAssignedMentor =
          actor.role === UserRole.MENTOR && actor.mentorProfileId
            ? await this.hasActiveMentorAssignment(
                actor.mentorProfileId,
                assignment.studentId,
              )
            : false;

        const evaluation = evaluateAssignmentManagementAccess(
          actor,
          assignment,
          {
            curatorAssignmentRole: curatorRole,
            isAssignedMentor,
          },
        );
        if (!evaluation.allowed) {
          throw new ForbiddenException(
            evaluation.reason ||
              'You do not have permission to manage or review this assignment.',
          );
        }
        isAdminOverride = evaluation.isAdminOverride;
      }
    } else {
      await this.assertCanReadStudent(actor, assignment.studentId);
    }

    if (
      assignment.archivedAt &&
      !options?.allowArchived &&
      actor.role !== UserRole.ADMIN
    ) {
      throw new NotFoundException(`Assignment "${assignmentId}" not found.`);
    }

    return {
      id: assignment.id,
      studentId: assignment.studentId,
      curatorId: assignment.curatorId ?? null,
      mentorId: assignment.mentorId ?? null,
      assignedById: assignment.assignedById,
      creatorRole: ownerRole,
      responsibleReviewerId:
        assignment.responsibleReviewerId ?? assignment.assignedById ?? null,
      isAdminOverride,
      archivedAt: assignment.archivedAt,
    };
  }

  async assertCanAccessSubmission(
    actor: AuthenticatedUser,
    submissionId: string,
  ): Promise<{ id: string; assignmentId: string; studentId: string }> {
    const submission = await this.prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        assignmentId: true,
        studentId: true,
        assignment: { select: { archivedAt: true } },
      },
    });

    if (!submission) {
      throw new NotFoundException(`Submission "${submissionId}" not found.`);
    }

    await this.assertCanReadStudent(actor, submission.studentId);

    if (submission.assignment.archivedAt && actor.role !== UserRole.ADMIN) {
      throw new NotFoundException(`Submission "${submissionId}" not found.`);
    }

    return {
      id: submission.id,
      assignmentId: submission.assignmentId,
      studentId: submission.studentId,
    };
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

  assertCanAccessMentor(
    actor: AuthenticatedUser,
    mentorId: string,
  ): void {
    if (actor.role === UserRole.ADMIN) {
      return;
    }

    if (
      actor.role === UserRole.MENTOR &&
      actor.mentorProfileId &&
      actor.mentorProfileId === mentorId
    ) {
      return;
    }

    throw new ForbiddenException(
      'You do not have permission to access this mentor profile.',
    );
  }

  async assertHasActivePrimaryStudents(
    actor: AuthenticatedUser,
    errorMessage = 'Only curators or mentors with at least one active assigned student can perform this action.',
  ): Promise<void> {
    if (actor.role === UserRole.ADMIN) {
      return;
    }
    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        throw new ForbiddenException(errorMessage);
      }
      const count = await this.prisma.mentorStudentAssignment.count({
        where: {
          mentorId: actor.mentorProfileId,
          isActive: true,
          student: { archivedAt: null },
        },
      });
      if (count === 0) {
        throw new ForbiddenException(errorMessage);
      }
      return;
    }
    if (actor.role !== UserRole.CURATOR || !actor.curatorProfileId) {
      throw new ForbiddenException(errorMessage);
    }
    const count = await this.prisma.curatorStudentAssignment.count({
      where: {
        curatorId: actor.curatorProfileId,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
        student: { archivedAt: null },
      },
    });
    if (count === 0) {
      throw new ForbiddenException(errorMessage);
    }
  }
}
