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
 * Resolves all active connected ADMIN userIds for global platform calendar visibility.
 */
export async function resolveConnectedAdminUserIds(
  prisma: PrismaService,
): Promise<string[]> {
  if (typeof prisma.googleCalendarConnection?.findMany !== 'function') {
    return [];
  }
  const rows = await prisma.googleCalendarConnection.findMany({
    where: {
      syncEnabled: true,
      revokedAt: null,
      user: { role: UserRole.ADMIN, archivedAt: null },
    },
    select: { userId: true },
  });
  return Array.from(new Set(rows.map((r) => r.userId).filter(Boolean)));
}

export type CalendarEventRecipientDescriptor =
  | {
      kind: 'STUDENT_ACADEMIC';
      studentProfileId: string;
    }
  | {
      kind: 'MEETING';
      studentProfileId: string;
      hostUserIds?: Array<string | null | undefined>;
      curatorId?: string | null;
      mentorId?: string | null;
    }
  | {
      kind: 'STAFF_PERSONAL_TASK';
      ownerUserId: string;
    }
  | {
      kind: 'STAFF_MEETING_FOLLOW_UP';
      ownerUserId: string;
    }
  | {
      kind: 'STUDENT_REQUEST';
      curatorIds?: Array<string | null | undefined>;
      mentorIds?: Array<string | null | undefined>;
    };

/**
 * Centralized role-based Google Calendar recipient resolver:
 * - ADMIN: global platform visibility (all students, all meetings, all staff personal tasks, all requests, all staff follow-ups).
 * - CURATOR: assigned students' academic events & meetings + own personal tasks, requests, and follow-ups only.
 * - MENTOR: assigned students' academic events & meetings + own personal tasks, requests, and follow-ups only.
 * - STUDENT: exclusively their own academic events and meetings (never staff tasks or other students).
 */
export async function resolveCalendarEventRecipients(
  prisma: PrismaService,
  descriptor: CalendarEventRecipientDescriptor,
): Promise<string[]> {
  const recipients = new Set<string>();

  if (descriptor.kind === 'STUDENT_ACADEMIC') {
    const [student, staffUserIds] = await Promise.all([
      typeof prisma.studentProfile?.findUnique === 'function'
        ? prisma.studentProfile
            .findUnique({
              where: { id: descriptor.studentProfileId },
              select: { userId: true },
            })
            .catch(() => null)
        : Promise.resolve(null),
      resolveConnectedStaffRecipientsForStudent(
        prisma,
        descriptor.studentProfileId,
      ).catch(() => []),
    ]);
    if (student?.userId) recipients.add(student.userId);
    for (const uid of staffUserIds) recipients.add(uid);
    return Array.from(recipients);
  }

  if (descriptor.kind === 'MEETING') {
    for (const h of descriptor.hostUserIds || []) {
      if (h) recipients.add(h);
    }
    const [student, assignedCurators, assignedMentors, directCurator, directMentor, admins] =
      await Promise.all([
        typeof prisma.studentProfile?.findUnique === 'function'
          ? prisma.studentProfile
              .findUnique({
                where: { id: descriptor.studentProfileId },
                select: { userId: true },
              })
              .catch(() => null)
          : Promise.resolve(null),
        typeof prisma.curatorStudentAssignment?.findMany === 'function'
          ? prisma.curatorStudentAssignment
              .findMany({
                where: { studentId: descriptor.studentProfileId, isActive: true },
                select: { curator: { select: { userId: true } } },
              })
              .catch(() => [])
          : Promise.resolve([]),
        typeof prisma.mentorStudentAssignment?.findMany === 'function'
          ? prisma.mentorStudentAssignment
              .findMany({
                where: { studentId: descriptor.studentProfileId, isActive: true },
                select: { mentor: { select: { userId: true } } },
              })
              .catch(() => [])
          : Promise.resolve([]),
        descriptor.curatorId &&
        typeof prisma.curatorProfile?.findUnique === 'function'
          ? prisma.curatorProfile
              .findUnique({
                where: { id: descriptor.curatorId },
                select: { userId: true },
              })
              .catch(() => null)
          : Promise.resolve(null),
        descriptor.mentorId &&
        typeof prisma.mentorProfile?.findUnique === 'function'
          ? prisma.mentorProfile
              .findUnique({
                where: { id: descriptor.mentorId },
                select: { userId: true },
              })
              .catch(() => null)
          : Promise.resolve(null),
        resolveConnectedAdminUserIds(prisma).catch(() => []),
      ]);

    if (student?.userId) recipients.add(student.userId);
    for (const row of assignedCurators) {
      if (row.curator?.userId) recipients.add(row.curator.userId);
    }
    for (const row of assignedMentors) {
      if (row.mentor?.userId) recipients.add(row.mentor.userId);
    }
    if (directCurator?.userId) recipients.add(directCurator.userId);
    if (directMentor?.userId) recipients.add(directMentor.userId);
    for (const adminId of admins) recipients.add(adminId);
    return Array.from(recipients);
  }

  if (
    descriptor.kind === 'STAFF_PERSONAL_TASK' ||
    descriptor.kind === 'STAFF_MEETING_FOLLOW_UP'
  ) {
    if (descriptor.ownerUserId) recipients.add(descriptor.ownerUserId);
    const admins = await resolveConnectedAdminUserIds(prisma).catch(() => []);
    for (const adminId of admins) recipients.add(adminId);
    return Array.from(recipients);
  }

  if (descriptor.kind === 'STUDENT_REQUEST') {
    const curatorIds = Array.from(
      new Set((descriptor.curatorIds || []).filter((x): x is string => Boolean(x))),
    );
    const mentorIds = Array.from(
      new Set((descriptor.mentorIds || []).filter((x): x is string => Boolean(x))),
    );
    const [curators, mentors, admins] = await Promise.all([
      curatorIds.length > 0 &&
      typeof prisma.curatorProfile?.findMany === 'function'
        ? prisma.curatorProfile
            .findMany({
              where: { id: { in: curatorIds } },
              select: { userId: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      mentorIds.length > 0 &&
      typeof prisma.mentorProfile?.findMany === 'function'
        ? prisma.mentorProfile
            .findMany({
              where: { id: { in: mentorIds } },
              select: { userId: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      resolveConnectedAdminUserIds(prisma).catch(() => []),
    ]);

    for (const c of curators) {
      if (c.userId) recipients.add(c.userId);
    }
    for (const m of mentors) {
      if (m.userId) recipients.add(m.userId);
    }
    for (const adminId of admins) recipients.add(adminId);
    return Array.from(recipients);
  }

  return [];
}

/**
 * Given a studentProfileId whose academic record changed (assignment, deadline, exam,
 * application, document requirement, goal, milestone), resolves ALL connected staff
 * userIds who should have their Google Calendar updated (active Curators, active Mentors,
 * and connected Admins with global or matching scope).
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
