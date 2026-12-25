import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  PriorityLevel,
  ReviewDecision,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { OwnershipService } from '../common/services/ownership.service';
import {
  evaluateAssignmentManagementAccess,
  isAssignmentOverdue,
  resolveAssignmentOwnerRole,
} from '../common/utils/overdue.util';
import { AssignmentsService } from './assignments/assignments.service';
import { StatisticsService } from './statistics/statistics.service';
import { StudentsService } from './students/students.service';
import { SubmissionsService } from './submissions/submissions.service';

/**
 * Comprehensive test suite verifying all 18 scenarios of complete Curator & Mentor separation:
 * independent relationships, assignment ownership, All/Curator/Mentor tabs, backend RBAC,
 * NOT_ACCEPTED rejection workflow, missed-deadline tracking, Admin override auditing,
 * and separated student statistics & PDF reports.
 */
describe('WISE — Complete Mentor & Curator Separation, Ownership, Rejection & Reporting', () => {
  const adminActor: any = {
    id: 'user-admin',
    role: UserRole.ADMIN,
    fullName: 'Platform Admin',
  };
  const curatorActor: any = {
    id: 'user-curator',
    role: UserRole.CURATOR,
    fullName: 'Clara Curator',
    curatorProfileId: 'cur-1',
  };
  const mentorActor: any = {
    id: 'user-mentor',
    role: UserRole.MENTOR,
    fullName: 'Marco Mentor',
    mentorProfileId: 'men-1',
  };
  const studentActor: any = {
    id: 'user-student',
    role: UserRole.STUDENT,
    fullName: 'Sofia Student',
    studentProfileId: 'stu-1',
  };

  function createInMemoryHarness() {
    const db: {
      curatorAssignments: any[];
      mentorAssignments: any[];
      assignments: any[];
      submissions: any[];
      reviews: any[];
      deadlines: any[];
      notifications: any[];
      activityLogs: any[];
    } = {
      curatorAssignments: [
        {
          id: 'csa-1',
          studentId: 'stu-1',
          curatorId: 'cur-1',
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
          assignedAt: new Date('2026-01-01T00:00:00Z'),
          student: {
            id: 'stu-1',
            userId: 'user-student',
            user: {
              id: 'user-student',
              fullName: 'Sofia Student',
              email: 'sofia@wise.edu',
            },
          },
          curator: {
            id: 'cur-1',
            userId: 'user-curator',
            specialization: 'US Admissions',
            region: 'North America',
            status: 'ACTIVE',
            bio: 'Senior Curator',
            joinedAt: new Date('2025-09-01T00:00:00Z'),
            user: {
              id: 'user-curator',
              fullName: 'Clara Curator',
              initials: 'CC',
              email: 'clara@wise.edu',
              phone: '+1-555-0101',
              role: UserRole.CURATOR,
            },
          },
        },
      ],
      mentorAssignments: [
        {
          id: 'msa-1',
          studentId: 'stu-1',
          mentorId: 'men-1',
          isActive: true,
          assignedAt: new Date('2026-01-05T00:00:00Z'),
          student: {
            id: 'stu-1',
            userId: 'user-student',
            user: {
              id: 'user-student',
              fullName: 'Sofia Student',
              email: 'sofia@wise.edu',
            },
          },
          mentor: {
            id: 'men-1',
            userId: 'user-mentor',
            specialization: 'STEM & Research',
            region: 'Europe',
            status: 'ACTIVE',
            bio: 'Dedicated Mentor',
            joinedAt: new Date('2025-10-01T00:00:00Z'),
            user: {
              id: 'user-mentor',
              fullName: 'Marco Mentor',
              initials: 'MM',
              email: 'marco@wise.edu',
              phone: '+1-555-0202',
              role: UserRole.MENTOR,
            },
          },
        },
      ],
      assignments: [],
      submissions: [],
      reviews: [],
      deadlines: [],
      notifications: [],
      activityLogs: [],
    };

    const usersById: Record<string, any> = {
      'user-admin': { id: 'user-admin', fullName: 'Platform Admin', initials: 'PA', role: UserRole.ADMIN, email: 'admin@wise.edu', isActive: true, archivedAt: null },
      'user-curator': { id: 'user-curator', fullName: 'Clara Curator', initials: 'CC', role: UserRole.CURATOR, email: 'clara@wise.edu', isActive: true, archivedAt: null, curatorProfile: { id: 'cur-1' } },
      'user-mentor': { id: 'user-mentor', fullName: 'Marco Mentor', initials: 'MM', role: UserRole.MENTOR, email: 'marco@wise.edu', isActive: true, archivedAt: null, mentorProfile: { id: 'men-1' } },
      'user-student': { id: 'user-student', fullName: 'Sofia Student', initials: 'SS', role: UserRole.STUDENT, email: 'sofia@wise.edu', isActive: true, archivedAt: null },
    };

    const hydrateAssignment = (row: any) => ({
      ...row,
      assignedBy: usersById[row.assignedById] ?? null,
      responsibleReviewer: row.responsibleReviewerId
        ? usersById[row.responsibleReviewerId] ?? null
        : null,
      rejectedBy: row.rejectedById ? usersById[row.rejectedById] ?? null : null,
      curator: row.curatorId === 'cur-1' ? db.curatorAssignments[0]?.curator ?? null : null,
      mentor: row.mentorId === 'men-1' ? db.mentorAssignments[0]?.mentor ?? null : null,
      student: {
        id: 'stu-1',
        userId: 'user-student',
        status: StudentStatus.ACTIVE,
        user: usersById['user-student'],
        curatorAssignments: db.curatorAssignments.filter((c) => c.isActive),
        mentorAssignments: db.mentorAssignments.filter((m) => m.isActive),
      },
      submissions: db.submissions
        .filter((s) => s.assignmentId === row.id)
        .sort((a, b) => b.attemptNumber - a.attemptNumber),
      reviews: db.reviews
        .filter((r) => r.assignmentId === row.id)
        .map((r) => ({ ...r, reviewer: usersById[r.reviewerId] })),
      reviewComments: [],
      checklistItems: [],
      category: { id: 'cat-1', name: 'Essays' },
      goal: null,
      milestone: null,
      template: null,
    });

    const matchesWhere = (row: any, where: any): boolean => {
      if (!where) return true;
      if (where.studentId) {
        if (typeof where.studentId === 'string' && row.studentId !== where.studentId) return false;
        if (where.studentId.in && !where.studentId.in.includes(row.studentId)) return false;
      }
      if (where.archivedAt === null && row.archivedAt !== null) return false;
      if (where.status) {
        if (typeof where.status === 'string' && row.status !== where.status) return false;
        if (where.status.in && !where.status.in.includes(row.status)) return false;
        if (where.status.not && row.status === where.status.not) return false;
      }
      if (where.creatorRole !== undefined && row.creatorRole !== where.creatorRole) return false;
      if (where.mentorId?.not === null && !row.mentorId) return false;
      if (where.currentDeadlineAt?.lt && !(row.currentDeadlineAt < where.currentDeadlineAt.lt)) return false;
      if (where.OR) {
        if (!where.OR.some((clause: any) => matchesWhere(row, clause))) return false;
      }
      if (where.AND) {
        if (!where.AND.every((clause: any) => matchesWhere(row, clause))) return false;
      }
      return true;
    };

    const prisma: any = {
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      $executeRaw: jest.fn().mockResolvedValue(1),
      user: {
        findUnique: jest.fn(async ({ where }: any) => usersById[where.id] ?? null),
      },
      systemSetting: {
        findUnique: jest.fn(async () => ({ notifyOnSubmission: true })),
      },
      curatorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.find(
            (c) =>
              (!where.studentId || c.studentId === where.studentId) &&
              (!where.curatorId || c.curatorId === where.curatorId) &&
              (!where.assignmentRole || c.assignmentRole === where.assignmentRole) &&
              (where.isActive === undefined || c.isActive === where.isActive),
          ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.filter(
            (c) =>
              (!where?.curatorId || c.curatorId === where.curatorId) &&
              (where?.isActive === undefined || c.isActive === where.isActive),
          ),
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const item = db.curatorAssignments.find((c) => c.id === where.id);
          Object.assign(item, data);
          return item;
        }),
      },
      mentorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) =>
          db.mentorAssignments.find(
            (m) =>
              (!where.studentId || m.studentId === where.studentId) &&
              (!where.mentorId || m.mentorId === where.mentorId) &&
              (where.isActive === undefined || m.isActive === where.isActive),
          ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) =>
          db.mentorAssignments.filter(
            (m) =>
              (!where?.mentorId || m.mentorId === where.mentorId) &&
              (where?.isActive === undefined || m.isActive === where.isActive),
          ),
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const item = db.mentorAssignments.find((m) => m.id === where.id);
          Object.assign(item, data);
          return item;
        }),
      },
      studentProfile: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id !== 'stu-1') return null;
          return {
            id: 'stu-1',
            userId: 'user-student',
            status: StudentStatus.ACTIVE,
            archivedAt: null,
            targetCountry: 'USA',
            major: 'Computer Science',
            citizenships: ['Kyrgyzstan'],
            cachedProgressPercent: 50,
            user: usersById['user-student'],
            admissionCycle: { id: 'cyc-1', name: '2026-2027', status: 'ACTIVE' },
            academicProfile: { gpa: '3.9', gradingScale: '4.0' },
            curatorAssignments: db.curatorAssignments.filter((c) => c.isActive),
            mentorAssignments: db.mentorAssignments.filter((m) => m.isActive),
            goals: [],
            universityApplications: [],
            assignments: db.assignments
              .filter((a) => !a.archivedAt)
              .map(hydrateAssignment),
            deadlines: db.deadlines,
            documents: [],
            schools: [],
            academicRecords: [],
            testScores: [],
            activities: [],
            groupMemberships: [],
          };
        }),
        update: jest.fn(async () => ({ id: 'stu-1' })),
      },
      studentAssignment: {
        create: jest.fn(async ({ data }: any) => {
          const id = `assign-${db.assignments.length + 1}`;
          const row = {
            id,
            ...data,
            rescheduleCount: 0,
            revisionCount: 0,
            missedDeadlineCount: data.missedDeadlineCount ?? 0,
            lastMissedDeadlineAt: null,
            rejectedAt: null,
            rejectedById: null,
            rejectionReason: null,
            actualSubmittedAt: null,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          db.assignments.push(row);
          return hydrateAssignment(row);
        }),
        findUnique: jest.fn(async ({ where }: any) => {
          const found = db.assignments.find((a) => a.id === where.id);
          return found ? hydrateAssignment(found) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const found = db.assignments.find((a) => a.id === where.id);
          if (!found) throw new Error('Not found');
          return hydrateAssignment(found);
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.assignments
            .filter((a) => matchesWhere(a, where))
            .map(hydrateAssignment),
        ),
        count: jest.fn(async ({ where }: any) =>
          db.assignments.filter((a) => matchesWhere(a, where)).length,
        ),
        groupBy: jest.fn(async ({ where }: any) => {
          const filtered = db.assignments.filter((a) => matchesWhere(a, where));
          const map = new Map<string, number>();
          for (const item of filtered) {
            map.set(item.status, (map.get(item.status) ?? 0) + 1);
          }
          return Array.from(map.entries()).map(([status, count]) => ({
            status,
            _count: { _all: count },
          }));
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = db.assignments.find((a) => a.id === where.id);
          if (data.missedDeadlineCount?.increment) {
            row.missedDeadlineCount =
              (row.missedDeadlineCount ?? 0) + data.missedDeadlineCount.increment;
          }
          for (const [k, v] of Object.entries(data)) {
            if (k === 'missedDeadlineCount' && typeof v === 'object') continue;
            if (k === 'revisionCount' && typeof v === 'object' && (v as any).increment) {
              row.revisionCount = (row.revisionCount ?? 0) + (v as any).increment;
              continue;
            }
            row[k] = v;
          }
          return hydrateAssignment(row);
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = db.assignments.filter(
            (a) => a.id === where.id && matchesWhere(a, where),
          );
          for (const row of matched) {
            for (const [k, v] of Object.entries(data)) {
              if (k === 'revisionCount' && typeof v === 'object' && (v as any).increment) {
                row.revisionCount = (row.revisionCount ?? 0) + (v as any).increment;
                continue;
              }
              row[k] = v;
            }
          }
          return { count: matched.length };
        }),
      },
      assignmentSubmission: {
        findFirst: jest.fn(async ({ where }: any) => {
          const list = db.submissions
            .filter((s) => s.assignmentId === where.assignmentId)
            .sort((a, b) => b.attemptNumber - a.attemptNumber);
          return list[0] ?? null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.submissions.filter(
            (s) => !where?.studentId || s.studentId === where.studentId,
          ),
        ),
        create: jest.fn(async ({ data }: any) => {
          const sub = { id: `sub-${db.submissions.length + 1}`, ...data };
          db.submissions.push(sub);
          return sub;
        }),
      },
      assignmentReview: {
        create: jest.fn(async ({ data }: any) => {
          const rev = {
            id: `rev-${db.reviews.length + 1}`,
            ...data,
            reviewer: usersById[data.reviewerId],
          };
          db.reviews.push(rev);
          return rev;
        }),
      },
      deadline: {
        create: jest.fn(async ({ data }: any) => {
          const dl = {
            id: `dl-${db.deadlines.length + 1}`,
            isCompleted: false,
            rescheduleCount: 0,
            historicalOverdue: false,
            ...data,
          };
          db.deadlines.push(dl);
          return dl;
        }),
        findMany: jest.fn(async () => db.deadlines),
        count: jest.fn(async () => db.deadlines.length),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = db.deadlines.filter(
            (d) => d.assignmentId === where.assignmentId,
          );
          for (const d of matched) Object.assign(d, data);
          return { count: matched.length };
        }),
      },
      notification: {
        create: jest.fn(async ({ data }: any) => {
          db.notifications.push(data);
          return data;
        }),
      },
      activityLog: {
        create: jest.fn(async ({ data }: any) => {
          db.activityLogs.push(data);
          return data;
        }),
      },
      goal: { findMany: jest.fn(async () => []) },
      goalMilestone: { groupBy: jest.fn(async () => []) },
      meeting: { groupBy: jest.fn(async () => []), count: jest.fn(async () => 0) },
      universityApplication: { groupBy: jest.fn(async () => []) },
      videoLessonProgress: { count: jest.fn(async () => 0) },
      videoLesson: { count: jest.fn(async () => 0) },
      testScore: { findMany: jest.fn(async () => []) },
      quizAttempt: {
        aggregate: jest.fn(async () => ({
          _avg: { scorePercent: null },
          _count: { _all: 0 },
        })),
      },
    };

    const notificationsService: any = {
      dispatch: jest.fn(async (payload: any) => {
        db.notifications.push(payload);
        return payload;
      }),
    };

    const ownershipService = new OwnershipService(prisma);
    const assignmentsService = new AssignmentsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const submissionsService = new SubmissionsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const studentsService = new StudentsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const statisticsService = new StatisticsService(
      prisma,
      undefined,
      ownershipService,
    );

    return {
      db,
      prisma,
      ownershipService,
      assignmentsService,
      submissionsService,
      studentsService,
      statisticsService,
      notificationsService,
    };
  }

  it('Scenarios 1–8: independent Curator & Mentor assignments appear in All, separate role tabs, and never misattribute creator', async () => {
    const { assignmentsService, studentsService } = createInMemoryHarness();
    const futureDeadline = new Date(Date.now() + 7 * 86_400_000).toISOString();

    // Scenario 3: Curator creates an assignment
    const curatorTask = await assignmentsService.createForStudent(
      curatorActor,
      'stu-1',
      {
        title: 'Curator Essay Outline',
        description: 'Outline your Common App personal statement',
        priority: PriorityLevel.HIGH,
        deadlineAt: futureDeadline,
      },
    );
    expect(curatorTask.creatorRole).toBe(UserRole.CURATOR);
    expect(curatorTask.curatorId).toBe('cur-1');
    expect(curatorTask.mentorId).toBeNull();
    expect(curatorTask.assignedById).toBe(curatorActor.id);
    expect(curatorTask.responsibleReviewerId).toBe(curatorActor.id);

    // Scenario 4: Mentor creates another assignment for the same student
    const mentorTask = await assignmentsService.createForStudent(
      mentorActor,
      'stu-1',
      {
        title: 'Mentor STEM Research Brief',
        description: 'Summarize two CS research papers',
        priority: PriorityLevel.MEDIUM,
        deadlineAt: futureDeadline,
      },
    );
    expect(mentorTask.creatorRole).toBe(UserRole.MENTOR);
    expect(mentorTask.mentorId).toBe('men-1');
    // Crucial: NEVER attach the student's Curator to a Mentor-created assignment
    expect(mentorTask.curatorId).toBeNull();
    expect(mentorTask.assignedById).toBe(mentorActor.id);
    expect(mentorTask.responsibleReviewerId).toBe(mentorActor.id);

    // Scenario 5: Student "All" tab includes BOTH Curator and Mentor assignments without duplicates
    const studentAll = await assignmentsService.findAll(studentActor, {
      page: 1,
      limit: 20,
      includeArchived: false,
    });
    expect(studentAll.data).toHaveLength(2);
    expect(studentAll.summary.total).toBe(2);
    expect(studentAll.summary.byRole?.CURATOR.total).toBe(1);
    expect(studentAll.summary.byRole?.MENTOR.total).toBe(1);

    // Scenario 8: Correct creator name & role on each assignment
    const mappedCurator = studentAll.data.find((a) => a.id === curatorTask.id)!;
    const mappedMentor = studentAll.data.find((a) => a.id === mentorTask.id)!;
    expect(mappedCurator.assignedBy?.fullName).toBe('Clara Curator');
    expect(mappedCurator.creatorRole).toBe(UserRole.CURATOR);
    expect(mappedMentor.assignedBy?.fullName).toBe('Marco Mentor');
    expect(mappedMentor.creatorRole).toBe(UserRole.MENTOR);

    // Scenario 6: Curator Assignments tab returns ONLY Curator assignment
    const curatorTab = await assignmentsService.findAll(studentActor, {
      page: 1,
      limit: 20,
      includeArchived: false,
      ownerRole: 'CURATOR',
    });
    expect(curatorTab.data).toHaveLength(1);
    expect(curatorTab.data[0].id).toBe(curatorTask.id);

    // Scenario 7: Mentor Assignments tab returns ONLY Mentor assignment
    const mentorTab = await assignmentsService.findAll(studentActor, {
      page: 1,
      limit: 20,
      includeArchived: false,
      ownerRole: 'MENTOR',
    });
    expect(mentorTab.data).toHaveLength(1);
    expect(mentorTab.data[0].id).toBe(mentorTask.id);

    // Scenario 1 & 2: Student profile shows both Curator and Mentor independently + unified overview
    const profile = await studentsService.findOneById(studentActor, 'stu-1');
    expect(profile.curatorAssignments[0].curator.user.fullName).toBe('Clara Curator');
    expect(profile.mentorAssignments[0].mentor.user.fullName).toBe('Marco Mentor');
    expect(profile.assignmentOverview.curator.total).toBe(1);
    expect(profile.assignmentOverview.mentor.total).toBe(1);
    expect(profile.assignmentOverview.overall.total).toBe(2);

    // Admin can remove Primary Curator without touching Mentor
    await studentsService.removePrimaryCurator(adminActor, 'stu-1', 'Rebalancing');
    const profileAfterRemove = await studentsService.findOneById(adminActor, 'stu-1');
    expect(profileAfterRemove.curatorAssignments).toHaveLength(0);
    expect(profileAfterRemove.mentorAssignments).toHaveLength(1);
    expect(profileAfterRemove.mentorAssignments[0].mentor.user.fullName).toBe('Marco Mentor');
  });

  it('Scenarios 9–13: enforces strict backend ownership (Curator cannot review Mentor task & vice versa), independent acceptance, revision, and Not Accepted rejection with reason', async () => {
    const { assignmentsService, submissionsService, notificationsService } =
      createInMemoryHarness();
    const futureDeadline = new Date(Date.now() + 5 * 86_400_000).toISOString();

    const curatorTask = await assignmentsService.createForStudent(
      curatorActor,
      'stu-1',
      { title: 'Curator Task', deadlineAt: futureDeadline },
    );
    const mentorTask = await assignmentsService.createForStudent(
      mentorActor,
      'stu-1',
      { title: 'Mentor Task', deadlineAt: futureDeadline },
    );

    // Student submits Mentor task -> Mentor (not Curator) is notified!
    await submissionsService.createForAssignment(studentActor, mentorTask.id, {
      textContent: 'My STEM research draft',
    });
    expect(notificationsService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: mentorActor.id,
        targetHref: '/mentor/assignments',
      }),
    );

    // Scenario 9: Curator CANNOT accept, reject, edit, or archive Mentor's assignment
    await expect(
      assignmentsService.createReview(curatorActor, mentorTask.id, {
        decision: ReviewDecision.APPROVED,
        feedback: 'Unauthorized approval',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      assignmentsService.updateAssignment(curatorActor, mentorTask.id, {
        title: 'Tampered title',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Scenario 10: Mentor CANNOT accept, reject, edit, or archive Curator's assignment
    await expect(
      assignmentsService.createReview(mentorActor, curatorTask.id, {
        decision: ReviewDecision.APPROVED,
        feedback: 'Unauthorized approval',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      assignmentsService.archiveAssignment(mentorActor, curatorTask.id),
    ).rejects.toThrow(ForbiddenException);

    // Student CANNOT review or modify ownership
    await expect(
      assignmentsService.createReview(studentActor, mentorTask.id, {
        decision: ReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Scenario 11: Mentor CAN request revision and then accept their own assignment
    const mentorRev = await assignmentsService.createReview(
      mentorActor,
      mentorTask.id,
      {
        decision: ReviewDecision.REVISION_REQUIRED,
        feedback: 'Please expand section 2',
      },
    );
    expect(mentorRev.assignment.status).toBe(AssignmentStatus.REVISION_REQUIRED);

    const mentorApproved = await assignmentsService.createReview(
      mentorActor,
      mentorTask.id,
      {
        decision: ReviewDecision.APPROVED,
        feedback: 'Great work!',
      },
    );
    expect(mentorApproved.assignment.status).toBe(AssignmentStatus.APPROVED);

    // Scenario 12 & 13: Curator CAN reject their own assignment as NOT_ACCEPTED (reason required!)
    await expect(
      assignmentsService.createReview(curatorActor, curatorTask.id, {
        decision: ReviewDecision.NOT_ACCEPTED,
      }),
    ).rejects.toThrow(BadRequestException);

    const curatorRejected = await assignmentsService.createReview(
      curatorActor,
      curatorTask.id,
      {
        decision: ReviewDecision.NOT_ACCEPTED,
        rejectionReason: 'Repeatedly missed deadlines and required materials not provided',
      },
    );
    expect(curatorRejected.assignment.status).toBe(AssignmentStatus.NOT_ACCEPTED);
    expect(curatorRejected.assignment.rejectionReason).toBe(
      'Repeatedly missed deadlines and required materials not provided',
    );
    expect(curatorRejected.assignment.rejectedById).toBe(curatorActor.id);

    // Student cannot silently resubmit a NOT_ACCEPTED assignment
    await expect(
      submissionsService.createForAssignment(studentActor, curatorTask.id, {
        textContent: 'Late attempt',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('Scenarios 14–18: tracks overdue vs Not Accepted distinctly, flags repeated missed deadlines, separates reports/PDFs, and logs explicit Admin overrides', async () => {
    const {
      db,
      assignmentsService,
      studentsService,
      statisticsService,
    } = createInMemoryHarness();

    const pastDeadline1 = new Date(Date.now() - 4 * 86_400_000).toISOString();
    const pastDeadline2 = new Date(Date.now() - 2 * 86_400_000).toISOString();

    const curatorOverdue = await assignmentsService.createForStudent(
      curatorActor,
      'stu-1',
      { title: 'Overdue Curator Essay', deadlineAt: pastDeadline1 },
    );
    const mentorOverdue = await assignmentsService.createForStudent(
      mentorActor,
      'stu-1',
      { title: 'Overdue Mentor Lab', deadlineAt: pastDeadline2 },
    );

    // Scenario 14: Overdue is identified without auto-rejecting to NOT_ACCEPTED
    expect(
      isAssignmentOverdue(curatorOverdue.status, curatorOverdue.currentDeadlineAt),
    ).toBe(true);
    expect(curatorOverdue.status).toBe(AssignmentStatus.ASSIGNED);
    expect(
      isAssignmentOverdue(AssignmentStatus.NOT_ACCEPTED, new Date(pastDeadline1)),
    ).toBe(false);

    // Scenario 15: Repeated missed deadlines reflected in discipline analytics
    const discipline = await studentsService.getStudentDisciplineAnalytics(
      adminActor,
      'stu-1',
    );
    expect(discipline.currentOverdueCount).toBe(2);
    expect(discipline.missedDeadlineCount).toBe(2);
    expect(discipline.repeatedMissedDeadlines).toBe(true);
    expect(discipline.curatorStats.overdue).toBe(1);
    expect(discipline.mentorStats.overdue).toBe(1);

    // Scenario 17: Admin performs explicit override on Mentor's assignment -> recorded in ActivityLog, original creator preserved!
    const adminOverrideRes = await assignmentsService.createReview(
      adminActor,
      mentorOverdue.id,
      {
        decision: ReviewDecision.NOT_ACCEPTED,
        rejectionReason: 'Repeated missed deadlines after escalation',
        overrideReason: 'Mentor on emergency leave',
      },
    );
    expect(adminOverrideRes.assignment.status).toBe(AssignmentStatus.NOT_ACCEPTED);
    // Original creator/owner MUST remain Marco Mentor!
    expect(adminOverrideRes.assignment.assignedById).toBe(mentorActor.id);
    expect(resolveAssignmentOwnerRole(adminOverrideRes.assignment)).toBe(UserRole.MENTOR);
    expect(adminOverrideRes.review.isAdminOverride).toBe(true);
    expect(
      db.activityLogs.some(
        (l) =>
          l.actionType === 'ADMIN_OVERRIDE_ASSIGNMENT_NOT_ACCEPTED' &&
          l.metadata?.isAdminOverride === true &&
          l.metadata?.originalOwnerRole === UserRole.MENTOR,
      ),
    ).toBe(true);

    // Admin explicit reviewer reassignment preserves creator while transferring review authority
    const reassigned = await assignmentsService.reassignReviewer(
      adminActor,
      curatorOverdue.id,
      {
        responsibleReviewerId: adminActor.id,
        reason: 'Temporary administrative review coverage',
      },
    );
    expect(reassigned.assignedById).toBe(curatorActor.id);
    expect(reassigned.creatorRole).toBe(UserRole.CURATOR);
    expect(reassigned.responsibleReviewerId).toBe(adminActor.id);

    // Scenario 16: Statistics & PDF report accurately distinguish Curator vs Mentor assignments
    const studentStats = await statisticsService.getStatistics(adminActor, {
      studentId: 'stu-1',
    });
    expect(studentStats.student?.profile?.primaryCuratorName).toBe('Clara Curator');
    expect(studentStats.student?.profile?.assignedMentorName).toBe('Marco Mentor');
    expect(studentStats.student?.assignments.byRole.curator.total).toBe(1);
    expect(studentStats.student?.assignments.byRole.mentor.total).toBe(1);
    expect(studentStats.student?.assignments.byRole.mentor.notAccepted).toBe(1);
    expect(studentStats.student?.assignments.notAccepted).toBe(1);

    const pdfExport = await statisticsService.exportStatisticsPdf(adminActor, {
      studentId: 'stu-1',
    });
    expect(pdfExport.filename).toContain('wise-student-');
    expect(pdfExport.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('evaluateAssignmentManagementAccess pure permission matrix holds for all roles', () => {
    const curatorOwned = {
      curatorId: 'cur-1',
      mentorId: null,
      assignedById: 'user-curator',
      creatorRole: UserRole.CURATOR,
      responsibleReviewerId: 'user-curator',
    };
    const mentorOwned = {
      curatorId: null,
      mentorId: 'men-1',
      assignedById: 'user-mentor',
      creatorRole: UserRole.MENTOR,
      responsibleReviewerId: 'user-mentor',
    };

    expect(
      evaluateAssignmentManagementAccess(curatorActor, curatorOwned, {
        curatorAssignmentRole: CuratorAssignmentRole.PRIMARY,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateAssignmentManagementAccess(curatorActor, mentorOwned, {
        curatorAssignmentRole: CuratorAssignmentRole.PRIMARY,
      }).allowed,
    ).toBe(false);
    expect(
      evaluateAssignmentManagementAccess(mentorActor, mentorOwned, {
        isAssignedMentor: true,
      }).allowed,
    ).toBe(true);
    expect(
      evaluateAssignmentManagementAccess(mentorActor, curatorOwned, {
        isAssignedMentor: true,
      }).allowed,
    ).toBe(false);
    expect(
      evaluateAssignmentManagementAccess(studentActor, curatorOwned).allowed,
    ).toBe(false);
    const adminOnMentor = evaluateAssignmentManagementAccess(adminActor, mentorOwned);
    expect(adminOnMentor.allowed).toBe(true);
    expect(adminOnMentor.isAdminOverride).toBe(true);
  });
});
