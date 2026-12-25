import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  CuratorStatus,
  MentorStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import {
  evaluateAssignmentManagementAccess,
  evaluateAssignmentReadAccess,
  resolveAssignmentOwnerRole,
} from '../utils/overdue.util';

export interface AccessibleStudentAssignmentScope {
  userId: string;
  role: UserRole;
  curatorProfileId: string | null;
  mentorProfileId: string | null;
  studentProfileId: string | null;
  assignedStudentIds: string[];
  writableStudentIds: string[];
  curatorRoleMap: Map<string, CuratorAssignmentRole>;
  mentorAssignedSet: Set<string>;
  /**
   * Prisma where filter restricting student_assignments strictly to the
   * authenticated user's authorized scope (student relationships + ownership/reviewer rules).
   */
  assignmentWhere: Prisma.StudentAssignmentWhereInput | null;
  /** True when the authenticated user has zero accessible scope and queries can short-circuit. */
  isEmpty: boolean;
}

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

  /**
   * Single authoritative resolver for a student's assigned Curator.
   * Shared by Meetings Availability, Meeting Booking, and Ownership checks
   * so Student Profile and Meeting Slots always agree on the same Curator.
   */
  async resolveAssignedCuratorForStudent(
    studentId: string,
  ): Promise<{ curatorId: string; assignmentRole: CuratorAssignmentRole } | null> {
    if (this.prisma.curatorStudentAssignment?.findMany) {
      const rows = await this.prisma.curatorStudentAssignment.findMany({
        where: {
          studentId,
          isActive: true,
        },
        include: {
          curator: {
            select: {
              id: true,
              userId: true,
              status: true,
              archivedAt: true,
              user: { select: { id: true, isActive: true, archivedAt: true } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
      });

      const isNotArchived = (row: any) =>
        !row.curator ||
        (!row.curator.archivedAt &&
          (!row.curator.user || !row.curator.user.archivedAt));

      const isEligible = (row: any) =>
        !row.curator ||
        (isNotArchived(row) &&
          row.curator.status !== CuratorStatus.INACTIVE &&
          row.curator.status !== CuratorStatus.PENDING &&
          (!row.curator.user || row.curator.user.isActive !== false));

      const primaryEligible = rows.filter(
        (r) =>
          (r.assignmentRole === CuratorAssignmentRole.PRIMARY ||
            !r.assignmentRole) &&
          isEligible(r),
      );
      const activePrimary = primaryEligible.find(
        (r) => !r.curator || r.curator.status === CuratorStatus.ACTIVE,
      );
      if (activePrimary) {
        return {
          curatorId: activePrimary.curatorId,
          assignmentRole:
            activePrimary.assignmentRole ?? CuratorAssignmentRole.PRIMARY,
        };
      }
      if (primaryEligible[0]) {
        return {
          curatorId: primaryEligible[0].curatorId,
          assignmentRole:
            primaryEligible[0].assignmentRole ?? CuratorAssignmentRole.PRIMARY,
        };
      }

      const anyEligible = rows.find((r) => isEligible(r));
      if (anyEligible) {
        return {
          curatorId: anyEligible.curatorId,
          assignmentRole:
            anyEligible.assignmentRole ?? CuratorAssignmentRole.SECONDARY,
        };
      }

      const nonArchivedPrimary = rows.find(
        (r) =>
          (r.assignmentRole === CuratorAssignmentRole.PRIMARY ||
            !r.assignmentRole) &&
          isNotArchived(r),
      );
      if (nonArchivedPrimary) {
        return {
          curatorId: nonArchivedPrimary.curatorId,
          assignmentRole:
            nonArchivedPrimary.assignmentRole ?? CuratorAssignmentRole.PRIMARY,
        };
      }

      const anyNonArchived = rows.find((r) => isNotArchived(r));
      if (anyNonArchived) {
        return {
          curatorId: anyNonArchived.curatorId,
          assignmentRole:
            anyNonArchived.assignmentRole ?? CuratorAssignmentRole.SECONDARY,
        };
      }
      return null;
    }

    if (!this.prisma.curatorStudentAssignment?.findFirst) return null;
    const row = await this.prisma.curatorStudentAssignment.findFirst({
      where: {
        studentId,
        isActive: true,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
      },
      orderBy: { assignedAt: 'desc' },
      select: { curatorId: true, assignmentRole: true },
    });
    return row
      ? {
          curatorId: row.curatorId,
          assignmentRole: row.assignmentRole ?? CuratorAssignmentRole.PRIMARY,
        }
      : null;
  }

  /**
   * Single authoritative resolver for a student's assigned Mentor.
   * Shared by Meetings Availability, Meeting Booking, and Ownership checks.
   */
  async resolveAssignedMentorForStudent(
    studentId: string,
  ): Promise<{ mentorId: string } | null> {
    if (!this.prisma.mentorStudentAssignment) return null;

    if (this.prisma.mentorStudentAssignment.findMany) {
      const rows = await this.prisma.mentorStudentAssignment.findMany({
        where: {
          studentId,
          isActive: true,
        },
        include: {
          mentor: {
            select: {
              id: true,
              userId: true,
              status: true,
              archivedAt: true,
              user: { select: { id: true, isActive: true, archivedAt: true } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
      });

      const isNotArchived = (row: any) =>
        !row.mentor ||
        (!row.mentor.archivedAt &&
          (!row.mentor.user || !row.mentor.user.archivedAt));

      const isEligible = (row: any) =>
        !row.mentor ||
        (isNotArchived(row) &&
          row.mentor.status !== MentorStatus.INACTIVE &&
          row.mentor.status !== MentorStatus.PENDING &&
          (!row.mentor.user || row.mentor.user.isActive !== false));

      const activeMentor = rows.find(
        (r) =>
          isEligible(r) &&
          (!r.mentor || r.mentor.status === MentorStatus.ACTIVE),
      );
      if (activeMentor) return { mentorId: activeMentor.mentorId };

      const anyEligible = rows.find((r) => isEligible(r));
      if (anyEligible) return { mentorId: anyEligible.mentorId };

      const nonArchived = rows.find((r) => isNotArchived(r));
      return nonArchived ? { mentorId: nonArchived.mentorId } : null;
    }

    if (!this.prisma.mentorStudentAssignment.findFirst) return null;
    const row = await this.prisma.mentorStudentAssignment.findFirst({
      where: {
        studentId,
        isActive: true,
      },
      orderBy: { assignedAt: 'desc' },
      select: { mentorId: true },
    });
    return row ? { mentorId: row.mentorId } : null;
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

  /**
   * Reusable server-side authorization scope for the authenticated user's
   * Student Assignments workspace. Enforces BOTH active student relationships
   * AND staff-specific assignment ownership / responsible reviewer rules.
   */
  async getAccessibleStudentAssignmentScope(
    actor: AuthenticatedUser,
    options?: { studentId?: string; personalOnly?: boolean },
  ): Promise<AccessibleStudentAssignmentScope> {
    const curatorRoleMap = new Map<string, CuratorAssignmentRole>();
    const mentorAssignedSet = new Set<string>();

    if (actor.role === UserRole.ADMIN) {
      const adminWhere: Prisma.StudentAssignmentWhereInput = {};
      if (options?.studentId) {
        adminWhere.studentId = options.studentId;
      }
      if (options?.personalOnly) {
        adminWhere.OR = [
          { responsibleReviewerId: actor.id },
          { assignedById: actor.id },
        ];
      }
      return {
        userId: actor.id,
        role: actor.role,
        curatorProfileId: actor.curatorProfileId ?? null,
        mentorProfileId: actor.mentorProfileId ?? null,
        studentProfileId: actor.studentProfileId ?? null,
        assignedStudentIds: [],
        writableStudentIds: [],
        curatorRoleMap,
        mentorAssignedSet,
        assignmentWhere: adminWhere,
        isEmpty: false,
      };
    }

    if (actor.role === UserRole.STUDENT) {
      if (!actor.studentProfileId) {
        return {
          userId: actor.id,
          role: actor.role,
          curatorProfileId: null,
          mentorProfileId: null,
          studentProfileId: null,
          assignedStudentIds: [],
          writableStudentIds: [],
          curatorRoleMap,
          mentorAssignedSet,
          assignmentWhere: null,
          isEmpty: true,
        };
      }
      if (options?.studentId && options.studentId !== actor.studentProfileId) {
        throw new ForbiddenException(
          'You do not have permission to access assignments for another student.',
        );
      }
      return {
        userId: actor.id,
        role: actor.role,
        curatorProfileId: null,
        mentorProfileId: null,
        studentProfileId: actor.studentProfileId,
        assignedStudentIds: [actor.studentProfileId],
        writableStudentIds: [],
        curatorRoleMap,
        mentorAssignedSet,
        assignmentWhere: { studentId: actor.studentProfileId },
        isEmpty: false,
      };
    }

    if (actor.role === UserRole.CURATOR) {
      if (!actor.curatorProfileId) {
        return {
          userId: actor.id,
          role: actor.role,
          curatorProfileId: null,
          mentorProfileId: null,
          studentProfileId: null,
          assignedStudentIds: [],
          writableStudentIds: [],
          curatorRoleMap,
          mentorAssignedSet,
          assignmentWhere: null,
          isEmpty: true,
        };
      }
      const roleMap = await this.getAssignedStudentRoleMap(
        actor.curatorProfileId,
      );
      for (const [sid, role] of roleMap.entries()) {
        curatorRoleMap.set(sid, role);
      }
      const assignedStudentIds = Array.from(curatorRoleMap.keys());
      const writableStudentIds = assignedStudentIds.filter(
        (sid) => curatorRoleMap.get(sid) === CuratorAssignmentRole.PRIMARY,
      );

      if (options?.studentId && !curatorRoleMap.has(options.studentId)) {
        throw new ForbiddenException(
          'You do not have permission to access assignments for this student.',
        );
      }
      if (assignedStudentIds.length === 0) {
        return {
          userId: actor.id,
          role: actor.role,
          curatorProfileId: actor.curatorProfileId,
          mentorProfileId: null,
          studentProfileId: null,
          assignedStudentIds: [],
          writableStudentIds: [],
          curatorRoleMap,
          mentorAssignedSet,
          assignmentWhere: null,
          isEmpty: true,
        };
      }

      const ownershipWhere: Prisma.StudentAssignmentWhereInput = {
        OR: [
          { responsibleReviewerId: actor.id },
          {
            AND: [
              {
                OR: [
                  { assignedById: actor.id },
                  { curatorId: actor.curatorProfileId },
                ],
              },
              { mentorId: null },
              {
                OR: [
                  { creatorRole: UserRole.CURATOR },
                  { creatorRole: null },
                ],
              },
              {
                OR: [
                  { responsibleReviewerId: null },
                  { responsibleReviewerId: actor.id },
                ],
              },
            ],
          },
        ],
      };

      return {
        userId: actor.id,
        role: actor.role,
        curatorProfileId: actor.curatorProfileId,
        mentorProfileId: null,
        studentProfileId: null,
        assignedStudentIds,
        writableStudentIds,
        curatorRoleMap,
        mentorAssignedSet,
        assignmentWhere: {
          AND: [
            {
              studentId: options?.studentId
                ? options.studentId
                : { in: assignedStudentIds },
            },
            ownershipWhere,
          ],
        },
        isEmpty: false,
      };
    }

    if (actor.role === UserRole.MENTOR) {
      if (!actor.mentorProfileId) {
        return {
          userId: actor.id,
          role: actor.role,
          curatorProfileId: null,
          mentorProfileId: null,
          studentProfileId: null,
          assignedStudentIds: [],
          writableStudentIds: [],
          curatorRoleMap,
          mentorAssignedSet,
          assignmentWhere: null,
          isEmpty: true,
        };
      }
      const assignedStudentIds = await this.getMentorAssignedStudentIds(
        actor.mentorProfileId,
      );
      for (const sid of assignedStudentIds) {
        mentorAssignedSet.add(sid);
      }

      if (options?.studentId && !mentorAssignedSet.has(options.studentId)) {
        throw new ForbiddenException(
          'You do not have permission to access assignments for this student.',
        );
      }
      if (assignedStudentIds.length === 0) {
        return {
          userId: actor.id,
          role: actor.role,
          curatorProfileId: null,
          mentorProfileId: actor.mentorProfileId,
          studentProfileId: null,
          assignedStudentIds: [],
          writableStudentIds: [],
          curatorRoleMap,
          mentorAssignedSet,
          assignmentWhere: null,
          isEmpty: true,
        };
      }

      const ownershipWhere: Prisma.StudentAssignmentWhereInput = {
        OR: [
          { responsibleReviewerId: actor.id },
          {
            AND: [
              {
                OR: [
                  { assignedById: actor.id },
                  { mentorId: actor.mentorProfileId },
                ],
              },
              { curatorId: null },
              {
                OR: [
                  { creatorRole: UserRole.MENTOR },
                  { creatorRole: null },
                ],
              },
              {
                OR: [
                  { responsibleReviewerId: null },
                  { responsibleReviewerId: actor.id },
                ],
              },
            ],
          },
        ],
      };

      return {
        userId: actor.id,
        role: actor.role,
        curatorProfileId: null,
        mentorProfileId: actor.mentorProfileId,
        studentProfileId: null,
        assignedStudentIds,
        writableStudentIds: assignedStudentIds,
        curatorRoleMap,
        mentorAssignedSet,
        assignmentWhere: {
          AND: [
            {
              studentId: options?.studentId
                ? options.studentId
                : { in: assignedStudentIds },
            },
            ownershipWhere,
          ],
        },
        isEmpty: false,
      };
    }

    return {
      userId: actor.id,
      role: actor.role,
      curatorProfileId: null,
      mentorProfileId: null,
      studentProfileId: null,
      assignedStudentIds: [],
      writableStudentIds: [],
      curatorRoleMap,
      mentorAssignedSet,
      assignmentWhere: null,
      isEmpty: true,
    };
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
      if (actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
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

        const readEval = evaluateAssignmentReadAccess(actor, assignment, {
          curatorAssignmentRole: curatorRole,
          isAssignedMentor,
        });
        if (!readEval.allowed) {
          throw new ForbiddenException(
            readEval.reason ||
              'You do not have permission to access this assignment.',
          );
        }
      }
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

    await this.assertCanAccessAssignment(
      actor,
      submission.assignmentId,
      false,
      { allowArchived: actor.role === UserRole.ADMIN },
    );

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
