import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  mergeEnabledCategories,
  mergeStudentSyncConfig,
  StudentSyncConfig,
} from './calendar-sync.types';

export interface EligibleCalendarStudent {
  id: string;
  fullName: string;
  email: string;
}

const STUDENT_ACADEMIC_CATEGORY_KEYS = [
  'studentAssignments',
  'studentDeadlines',
  'studentExams',
  'studentApplications',
  'studentGoalsMilestones',
] as const;

/**
 * Resolves all active studentProfileIds that a staff member is strictly authorized
 * to access in WISE, reusing the exact CuratorStudentAssignment / MentorStudentAssignment
 * ownership relationships.
 */
export async function resolveAllAuthorizedStudentsForStaff(
  prisma: PrismaService,
  params: {
    role: UserRole;
    curatorProfileId: string | null;
    mentorProfileId: string | null;
  },
): Promise<EligibleCalendarStudent[]> {
  if (params.role === UserRole.CURATOR) {
    if (
      !params.curatorProfileId ||
      typeof prisma.curatorStudentAssignment?.findMany !== 'function'
    ) {
      return [];
    }
    const rows = await prisma.curatorStudentAssignment.findMany({
      where: {
        curatorId: params.curatorProfileId,
        isActive: true,
        student: { archivedAt: null },
      },
      select: {
        student: {
          select: {
            id: true,
            user: { select: { fullName: true, email: true } },
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });
    const deduped = new Map<string, EligibleCalendarStudent>();
    for (const row of rows) {
      if (!row.student?.id) continue;
      deduped.set(row.student.id, {
        id: row.student.id,
        fullName: row.student.user?.fullName || 'Student',
        email: row.student.user?.email || '',
      });
    }
    return Array.from(deduped.values());
  }

  if (params.role === UserRole.MENTOR) {
    if (
      !params.mentorProfileId ||
      typeof prisma.mentorStudentAssignment?.findMany !== 'function'
    ) {
      return [];
    }
    const rows = await prisma.mentorStudentAssignment.findMany({
      where: {
        mentorId: params.mentorProfileId,
        isActive: true,
        student: { archivedAt: null },
      },
      select: {
        student: {
          select: {
            id: true,
            user: { select: { fullName: true, email: true } },
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });
    const deduped = new Map<string, EligibleCalendarStudent>();
    for (const row of rows) {
      if (!row.student?.id) continue;
      deduped.set(row.student.id, {
        id: row.student.id,
        fullName: row.student.user?.fullName || 'Student',
        email: row.student.user?.email || '',
      });
    }
    return Array.from(deduped.values());
  }

  if (params.role === UserRole.ADMIN) {
    if (typeof prisma.studentProfile?.findMany !== 'function') {
      return [];
    }
    const students = await prisma.studentProfile.findMany({
      where: { archivedAt: null },
      select: {
        id: true,
        user: { select: { fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    });
    return students.map((s) => ({
      id: s.id,
      fullName: s.user?.fullName || 'Student',
      email: s.user?.email || '',
    }));
  }

  return [];
}

/**
 * Resolves the exact list of studentProfileIds that should be synchronized into a staff
 * user's Google Calendar, strictly intersecting their preference with live DB authorization.
 * Never trusts unverified frontend student IDs.
 */
export async function resolveEffectiveStudentIdsForStaffCalendar(
  prisma: PrismaService,
  params: {
    role: UserRole;
    curatorProfileId: string | null;
    mentorProfileId: string | null;
    studentSyncConfig: StudentSyncConfig;
  },
): Promise<string[]> {
  if (
    params.role === UserRole.STUDENT ||
    params.studentSyncConfig.scope === 'NONE'
  ) {
    return [];
  }

  const authorized = await resolveAllAuthorizedStudentsForStaff(prisma, {
    role: params.role,
    curatorProfileId: params.curatorProfileId,
    mentorProfileId: params.mentorProfileId,
  });
  const authorizedIds = authorized.map((s) => s.id);
  if (authorizedIds.length === 0) return [];

  if (params.studentSyncConfig.scope === 'ALL_AUTHORIZED') {
    return authorizedIds;
  }

  // SELECTED scope: strictly intersect with currently authorized students
  const authorizedSet = new Set(authorizedIds);
  return params.studentSyncConfig.selectedStudentIds.filter((id) =>
    authorizedSet.has(id),
  );
}

/**
 * Given a studentProfileId whose academic record changed (assignment, deadline, exam,
 * application, document requirement, goal, milestone), resolves ALL connected staff
 * userIds who should have their Google Calendar updated (active Curators, active Mentors,
 * and Admins who explicitly opted into syncing this student).
 */
export async function resolveConnectedStaffRecipientsForStudent(
  prisma: PrismaService,
  studentProfileId: string,
): Promise<string[]> {
  const recipientUserIds = new Set<string>();

  const [curatorAssignments, mentorAssignments, adminConnections] =
    await Promise.all([
      typeof prisma.curatorStudentAssignment?.findMany === 'function'
        ? prisma.curatorStudentAssignment.findMany({
            where: { studentId: studentProfileId, isActive: true },
            select: { curator: { select: { userId: true } } },
          })
        : Promise.resolve([]),
      typeof prisma.mentorStudentAssignment?.findMany === 'function'
        ? prisma.mentorStudentAssignment.findMany({
            where: { studentId: studentProfileId, isActive: true },
            select: { mentor: { select: { userId: true } } },
          })
        : Promise.resolve([]),
      typeof prisma.googleCalendarConnection?.findMany === 'function'
        ? prisma.googleCalendarConnection.findMany({
            where: {
              syncEnabled: true,
              revokedAt: null,
              user: { role: UserRole.ADMIN, archivedAt: null },
            },
            select: {
              userId: true,
              enabledCategories: true,
              studentSyncConfig: true,
            },
            take: 50,
          })
        : Promise.resolve([]),
    ]);

  for (const row of curatorAssignments) {
    if (row.curator?.userId) recipientUserIds.add(row.curator.userId);
  }
  for (const row of mentorAssignments) {
    if (row.mentor?.userId) recipientUserIds.add(row.mentor.userId);
  }

  for (const conn of adminConnections) {
    const categories = mergeEnabledCategories(
      UserRole.ADMIN,
      conn.enabledCategories,
    );
    const anyStudentCategoryEnabled = STUDENT_ACADEMIC_CATEGORY_KEYS.some(
      (k) => categories[k],
    );
    if (!anyStudentCategoryEnabled) continue;

    const cfg = mergeStudentSyncConfig(UserRole.ADMIN, conn.studentSyncConfig);
    if (
      cfg.scope === 'ALL_AUTHORIZED' ||
      (cfg.scope === 'SELECTED' &&
        cfg.selectedStudentIds.includes(studentProfileId))
    ) {
      recipientUserIds.add(conn.userId);
    }
  }

  return Array.from(recipientUserIds);
}
