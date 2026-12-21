import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CuratorAssignmentRole,
  GoalStatus,
  MilestoneStatus,
  StudentRequestStatus,
  TestType,
  UserRole,
} from '@prisma/client';
import { OwnershipService } from '../common/services/ownership.service';
import { validateStandardizedTestScore } from '../common/utils/test-score.util';
import { GoalsService } from './goals/goals.service';
import {
  GoalReviewDecision,
  MilestoneReviewDecision,
} from './goals/dto/goals.dto';
import { RequestsService } from './requests/requests.service';
import { StudentRequestReviewDecision } from './requests/dto/requests.dto';
import { AcademicProfileService } from './students/academic-profile.service';
import { StudentsService } from './students/students.service';

/**
 * Comprehensive regression suite covering Mentor feature parity with Curator,
 * independent Goal / Milestone / Request ownership & notifications,
 * Mentor student onboarding, and the Flexible & Extensible Examination System.
 */
describe('WISE — Mentor Feature Parity, Ownership Isolation & Flexible Examination System', () => {
  const adminActor: any = {
    id: 'user-admin',
    role: UserRole.ADMIN,
    fullName: 'Platform Admin',
  };
  const curatorActor: any = {
    id: 'user-curator',
    role: UserRole.CURATOR,
    fullName: 'Anna Smith',
    curatorProfileId: 'cur-1',
  };
  const mentorActor: any = {
    id: 'user-mentor',
    role: UserRole.MENTOR,
    fullName: 'David Johnson',
    mentorProfileId: 'men-1',
  };
  const studentActor: any = {
    id: 'user-student',
    role: UserRole.STUDENT,
    fullName: 'Amina Student',
    studentProfileId: 'stu-1',
  };

  function createHarness() {
    const db: {
      goals: any[];
      milestones: any[];
      requests: any[];
      testScores: any[];
      notifications: any[];
      activityLogs: any[];
      students: any[];
      mentorAssignments: any[];
      curatorAssignments: any[];
    } = {
      goals: [],
      milestones: [],
      requests: [],
      testScores: [
        {
          id: 'ts-legacy-ielts',
          studentId: 'stu-1',
          testType: TestType.IELTS,
          name: 'IELTS Academic',
          examCategory: 'Language Proficiency',
          score: '7.5',
          maxScore: '9.0',
          scoreFormat: 'Band Score',
          resultStatus: 'COMPLETED',
          isVerified: true,
          archivedAt: null,
          createdAt: new Date('2026-01-10T00:00:00Z'),
        },
      ],
      notifications: [],
      activityLogs: [],
      students: [],
      mentorAssignments: [
        {
          id: 'msa-1',
          studentId: 'stu-1',
          mentorId: 'men-1',
          isActive: true,
          mentor: {
            id: 'men-1',
            userId: 'user-mentor',
            user: { id: 'user-mentor', fullName: 'David Johnson', email: 'david@wise.edu', role: UserRole.MENTOR },
          },
        },
      ],
      curatorAssignments: [
        {
          id: 'csa-1',
          studentId: 'stu-1',
          curatorId: 'cur-1',
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
          curator: {
            id: 'cur-1',
            userId: 'user-curator',
            user: { id: 'user-curator', fullName: 'Anna Smith', email: 'anna@wise.edu', role: UserRole.CURATOR },
          },
        },
      ],
    };

    const users: Record<string, any> = {
      'user-admin': { id: 'user-admin', fullName: 'Platform Admin', role: UserRole.ADMIN, email: 'admin@wise.edu', isActive: true },
      'user-curator': { id: 'user-curator', fullName: 'Anna Smith', role: UserRole.CURATOR, email: 'anna@wise.edu', isActive: true },
      'user-mentor': { id: 'user-mentor', fullName: 'David Johnson', role: UserRole.MENTOR, email: 'david@wise.edu', isActive: true },
      'user-student': { id: 'user-student', fullName: 'Amina Student', role: UserRole.STUDENT, email: 'amina@wise.edu', isActive: true },
    };

    const hydrateGoal = (g: any) => ({
      ...g,
      createdBy: users[g.createdById] ?? null,
      curator: g.curatorId === 'cur-1' ? db.curatorAssignments[0].curator : null,
      mentor: g.mentorId === 'men-1' ? db.mentorAssignments[0].mentor : null,
      milestones: db.milestones
        .filter((m) => m.goalId === g.id && !m.archivedAt)
        .map((m) => ({
          ...m,
          curator: m.curatorId === 'cur-1' ? db.curatorAssignments[0].curator : null,
          mentor: m.mentorId === 'men-1' ? db.mentorAssignments[0].mentor : null,
          createdBy: users[m.createdById] ?? null,
          assignments: [],
          attachments: [],
          reviews: [],
        })),
      confirmedBy: g.confirmedById ? users[g.confirmedById] : null,
    });

    const hydrateRequest = (r: any) => ({
      ...r,
      student: { id: 'stu-1', userId: 'user-student', user: users['user-student'] },
      curator: r.curatorId === 'cur-1' ? db.curatorAssignments[0].curator : null,
      mentor: r.mentorId === 'men-1' ? db.mentorAssignments[0].mentor : null,
      category: { id: 'rcat-1', nameEn: 'Essay Review', nameRu: 'Проверка эссе', isActive: true },
      reviewedBy: r.reviewedById ? users[r.reviewedById] : null,
      attachments: [],
    });

    const prisma: any = {
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      user: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.email) {
            return Object.values(users).find((u) => u.email === where.email) ?? null;
          }
          return users[where.id] ?? null;
        }),
        findMany: jest.fn(async () => [users['user-admin']]),
        create: jest.fn(async ({ data }: any) => {
          const id = `user-stu-new-${db.students.length + 1}`;
          const u = { id, ...data };
          users[id] = u;
          return u;
        }),
      },
      mentorProfile: {
        findUnique: jest.fn(async ({ where }: any) =>
          where.id === 'men-1'
            ? { id: 'men-1', userId: 'user-mentor', status: 'ACTIVE', capacity: 50, archivedAt: null, user: { isActive: true } }
            : null,
        ),
      },
      curatorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.find(
            (c) =>
              (!where.studentId || c.studentId === where.studentId) &&
              (!where.curatorId || c.curatorId === where.curatorId) &&
              (where.isActive === undefined || c.isActive === where.isActive),
          ) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.filter(
            (c) =>
              (!where?.studentId || c.studentId === where.studentId) &&
              (!where?.curatorId || c.curatorId === where.curatorId) &&
              (where?.isActive === undefined || c.isActive === where.isActive),
          ),
        ),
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
              (!where?.studentId || m.studentId === where.studentId) &&
              (!where?.mentorId || m.mentorId === where.mentorId) &&
              (where?.isActive === undefined || m.isActive === where.isActive),
          ),
        ),
        count: jest.fn(async () => db.mentorAssignments.filter((m) => m.isActive).length),
      },
      studentProfile: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id !== 'stu-1') return null;
          return {
            id: 'stu-1',
            userId: 'user-student',
            archivedAt: null,
            user: users['user-student'],
            curatorAssignments: db.curatorAssignments.filter((c) => c.isActive),
            mentorAssignments: db.mentorAssignments.filter((m) => m.isActive),
            testScores: db.testScores.filter((t) => !t.archivedAt),
            schools: [],
            academicRecords: [],
            activities: [],
          };
        }),
        create: jest.fn(async ({ data }: any) => {
          const id = `stu-new-${db.students.length + 1}`;
          const created = {
            id,
            ...data,
            user: users[data.userId],
            curatorAssignments: data.curatorAssignments?.create ? [data.curatorAssignments.create] : [],
            mentorAssignments: data.mentorAssignments?.create ? [data.mentorAssignments.create] : [],
          };
          db.students.push(created);
          return created;
        }),
        update: jest.fn(async () => ({ id: 'stu-1' })),
      },
      goal: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `goal-${db.goals.length + 1}`,
            archivedAt: null,
            createdAt: new Date(),
            ...data,
          };
          db.goals.push(row);
          return row;
        }),
        findUnique: jest.fn(async ({ where }: any) => {
          const g = db.goals.find((x) => x.id === where.id);
          return g ? hydrateGoal(g) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const g = db.goals.find((x) => x.id === where.id);
          if (!g) throw new Error('Goal not found');
          return hydrateGoal(g);
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.goals
            .filter((g) => (!where?.studentId || g.studentId === where.studentId) && !g.archivedAt)
            .map(hydrateGoal),
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const g = db.goals.find((x) => x.id === where.id);
          Object.assign(g, data);
          return hydrateGoal(g);
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = db.goals.filter(
            (g) => g.id === where.id && (!where.status?.not || g.status !== where.status.not),
          );
          for (const g of matched) Object.assign(g, data);
          return { count: matched.length };
        }),
      },
      goalMilestone: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `ms-${db.milestones.length + 1}`,
            revisionCount: 0,
            archivedAt: null,
            createdAt: new Date(),
            ...data,
          };
          db.milestones.push(row);
          return row;
        }),
        findFirst: jest.fn(async ({ where }: any) =>
          db.milestones.find((m) => m.id === where.id && (!where.goalId || m.goalId === where.goalId)) ?? null,
        ),
        findUnique: jest.fn(async ({ where }: any) => {
          const m = db.milestones.find((x) => x.id === where.id);
          return m
            ? {
                ...m,
                curator: m.curatorId === 'cur-1' ? db.curatorAssignments[0].curator : null,
                mentor: m.mentorId === 'men-1' ? db.mentorAssignments[0].mentor : null,
              }
            : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const m = db.milestones.find((x) => x.id === where.id);
          if (!m) throw new Error('Milestone not found');
          return {
            ...m,
            curator: m.curatorId === 'cur-1' ? db.curatorAssignments[0].curator : null,
            mentor: m.mentorId === 'men-1' ? db.mentorAssignments[0].mentor : null,
          };
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.milestones.filter((m) => m.goalId === where.goalId && !m.archivedAt),
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const m = db.milestones.find((x) => x.id === where.id);
          Object.assign(m, data);
          return m;
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = db.milestones.filter((m) => m.id === where.id);
          for (const m of matched) Object.assign(m, data);
          return { count: matched.length };
        }),
      },
      goalHistory: { create: jest.fn(async () => ({})) },
      milestoneReview: { create: jest.fn(async () => ({})) },
      studentAssignment: {
        create: jest.fn(async ({ data }: any) => ({ id: `sa-${Math.random()}`, ...data })),
      },
      deadline: { create: jest.fn(async ({ data }: any) => ({ id: 'dl-1', ...data })) },
      studentRequestCategory: {
        findFirst: jest.fn(async () => ({ id: 'rcat-1', nameEn: 'Essay Review', isActive: true })),
      },
      studentRequest: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `req-${db.requests.length + 1}`,
            revisionCount: 0,
            archivedAt: null,
            createdAt: new Date(),
            ...data,
          };
          db.requests.push(row);
          return hydrateRequest(row);
        }),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = db.requests.find((r) => r.id === where.id && !r.archivedAt);
          return found ? hydrateRequest(found) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const found = db.requests.find((r) => r.id === where.id);
          if (!found) throw new Error('Request not found');
          return hydrateRequest(found);
        }),
        findMany: jest.fn(async () => db.requests.filter((r) => !r.archivedAt).map(hydrateRequest)),
        count: jest.fn(async () => db.requests.filter((r) => !r.archivedAt).length),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = db.requests.filter(
            (r) => r.id === where.id && (!where.status?.not || r.status !== where.status.not),
          );
          for (const r of matched) Object.assign(r, data);
          return { count: matched.length };
        }),
      },
      testScore: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `ts-${db.testScores.length + 1}`,
            archivedAt: null,
            createdAt: new Date(),
            ...data,
          };
          db.testScores.push(row);
          return {
            ...row,
            createdBy: users[row.createdById] ?? null,
            verifiedBy: row.verifiedById ? users[row.verifiedById] : null,
            document: null,
          };
        }),
        findFirst: jest.fn(async ({ where }: any) =>
          db.testScores.find((t) => t.id === where.id && t.studentId === where.studentId && !t.archivedAt) ?? null,
        ),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const row = db.testScores.find((t) => t.id === where.id);
          return {
            ...row,
            createdBy: users[row.createdById] ?? null,
            verifiedBy: row.verifiedById ? users[row.verifiedById] : null,
            document: null,
          };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = db.testScores.find((t) => t.id === where.id);
          Object.assign(row, data);
          return {
            ...row,
            createdBy: users[row.createdById] ?? null,
            verifiedBy: row.verifiedById ? users[row.verifiedById] : null,
            document: null,
          };
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matched = db.testScores.filter((t) => t.id === where.id);
          for (const t of matched) Object.assign(t, data);
          return { count: matched.length };
        }),
      },
      activityLog: {
        create: jest.fn(async ({ data }: any) => {
          db.activityLogs.push(data);
          return data;
        }),
      },
    };

    const notificationsService: any = {
      dispatch: jest.fn(async (payload: any) => {
        db.notifications.push(payload);
        return payload;
      }),
    };

    const ownershipService = new OwnershipService(prisma);
    const goalsService = new GoalsService(prisma, ownershipService, notificationsService);
    const requestsService = new RequestsService(prisma, ownershipService, notificationsService);
    const academicProfileService = new AcademicProfileService(prisma, ownershipService);
    const studentsService = new StudentsService(prisma, ownershipService, notificationsService);

    return {
      db,
      goalsService,
      requestsService,
      academicProfileService,
      studentsService,
      notificationsService,
    };
  }

  it('Mentor onboards a new student independently without attaching a Curator', async () => {
    const { studentsService, db } = createHarness();
    const res = await studentsService.createStudent(mentorActor, {
      email: 'new.mentee@wise.edu',
      firstName: 'Nadia',
      lastName: 'Mentee',
      country: 'Kazakhstan',
    });

    expect(res.student.mentorAssignments).toHaveLength(1);
    expect(res.student.mentorAssignments[0].mentorId).toBe('men-1');
    expect(res.student.curatorAssignments).toHaveLength(0);
    expect(
      db.activityLogs.some(
        (l) => l.actionType === 'STUDENT_CREATED' && l.mentorId === 'men-1' && l.curatorId === null,
      ),
    ).toBe(true);
  });

  it('Mentor creates Goals & Milestones attributed strictly to Mentor; enforces cross-role isolation and Mentor notifications', async () => {
    const { goalsService, notificationsService, db } = createHarness();

    const mentorGoalRes = await goalsService.createGoal(mentorActor, 'stu-1', {
      title: 'STEM Research Portfolio',
      weight: 30,
      milestones: [
        {
          title: 'Literature Review',
          newAssignments: [{ title: 'Summarize 5 papers' }],
        },
      ],
    } as any);

    const mentorGoal = mentorGoalRes.goal;
    expect(mentorGoal.mentorId).toBe('men-1');
    expect(mentorGoal.curatorId).toBeNull();
    expect(mentorGoal.creatorRole).toBe(UserRole.MENTOR);
    expect(mentorGoal.canManage).toBe(true);

    const curatorGoalRes = await goalsService.createGoal(curatorActor, 'stu-1', {
      title: 'Common App Essay Strategy',
      weight: 40,
      milestones: [
        {
          title: 'Brainstorm Themes',
          newAssignments: [{ title: 'Outline 3 personal stories' }],
        },
      ],
    } as any);
    const curatorGoal = curatorGoalRes.goal;
    expect(curatorGoal.curatorId).toBe('cur-1');
    expect(curatorGoal.mentorId).toBeNull();
    expect(curatorGoal.creatorRole).toBe(UserRole.CURATOR);

    // Curator CANNOT edit, review, or archive Mentor's Goal or Milestone
    await expect(
      goalsService.updateGoal(curatorActor, mentorGoal.id, { title: 'Hijacked' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      goalsService.reviewGoal(curatorActor, mentorGoal.id, {
        decision: GoalReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      goalsService.reviewMilestone(curatorActor, mentorGoal.id, mentorGoal.milestones[0].id, {
        decision: MilestoneReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Mentor CANNOT edit, review, or archive Curator's Goal
    await expect(
      goalsService.reviewGoal(mentorActor, curatorGoal.id, {
        decision: GoalReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Student submits Mentor's goal for review -> notifies Mentor (NOT Curator!)
    notificationsService.dispatch.mockClear();
    await goalsService.submitForReview(studentActor, mentorGoal.id, {
      studentProgressNote: 'Completed literature review',
    });
    expect(notificationsService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: mentorActor.id,
        targetHref: '/mentor/students/stu-1?tab=goals',
      }),
    );
    expect(notificationsService.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ recipientUserId: curatorActor.id }),
    );

    // Mentor CAN approve their own Goal
    const approved = await goalsService.reviewGoal(mentorActor, mentorGoal.id, {
      decision: GoalReviewDecision.APPROVED,
      feedback: 'Excellent research synthesis',
    });
    expect(approved.goal.status).toBe(GoalStatus.COMPLETED);

    // Admin CAN override Curator's Goal -> recorded with ADMIN_OVERRIDE_GOAL_APPROVED
    const adminApproved = await goalsService.reviewGoal(adminActor, curatorGoal.id, {
      decision: GoalReviewDecision.APPROVED,
      feedback: 'Admin verified',
    });
    expect(adminApproved.goal.status).toBe(GoalStatus.COMPLETED);
    expect(
      db.activityLogs.some((l) => l.actionType === 'ADMIN_OVERRIDE_GOAL_APPROVED'),
    ).toBe(true);
  });

  it('Student Requests support Mentor-only, Curator-only, and Both routing with strict review isolation & Mentor notifications', async () => {
    const { requestsService, notificationsService, db } = createHarness();

    // Student sends a Mentor-only request
    const mentorReq = await requestsService.create(studentActor, {
      categoryId: 'rcat-1',
      title: 'Review my CS research abstract',
      targetRole: UserRole.MENTOR,
      links: [{ title: 'Google Doc', url: 'https://docs.google.com/document/d/abc' }],
    });
    expect(mentorReq.mentorId).toBe('men-1');
    expect(mentorReq.curatorId).toBeNull();
    expect(mentorReq.targetRole).toBe(UserRole.MENTOR);
    expect(notificationsService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: mentorActor.id,
        targetHref: '/mentor/students/stu-1?tab=requests',
      }),
    );

    // Curator CANNOT approve or reject a Mentor-only request
    await expect(
      requestsService.review(curatorActor, mentorReq.id, {
        decision: StudentRequestReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Mentor CAN approve their own targeted request
    const reviewed = await requestsService.review(mentorActor, mentorReq.id, {
      decision: StudentRequestReviewDecision.APPROVED,
      feedback: 'Strong abstract!',
    });
    expect(reviewed.status).toBe(StudentRequestStatus.APPROVED);
    expect(reviewed.reviewedById).toBe(mentorActor.id);
    expect(
      db.activityLogs.some(
        (l) => l.actionType === 'STUDENT_REQUEST_APPROVED' && l.mentorId === 'men-1',
      ),
    ).toBe(true);

    // Student sends a Curator-only request -> Mentor CANNOT review it
    const curatorReq = await requestsService.create(studentActor, {
      categoryId: 'rcat-1',
      title: 'Confirm Common App school list',
      targetRole: UserRole.CURATOR,
    });
    await expect(
      requestsService.review(mentorActor, curatorReq.id, {
        decision: StudentRequestReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Flexible & Extensible Examination System supports predefined exams, custom exams (CSCA, HSK, JLPT), planned exams, Mentor management, and preserves legacy records', async () => {
    const { academicProfileService, db } = createHarness();

    // 1. Existing legacy IELTS record remains intact
    const initialProfile = await academicProfileService.getFullAcademicProfile(
      mentorActor,
      'stu-1',
    );
    expect(initialProfile.testScores).toHaveLength(1);
    expect(initialProfile.testScores[0].name).toBe('IELTS Academic');
    expect(initialProfile.testScores[0].score).toBe('7.5');

    // 2. Mentor adds a custom CSCA examination (no code/enum change needed!)
    const csca = await academicProfileService.addTestScore(mentorActor, 'stu-1', {
      name: 'CSCA',
      examCategory: 'Academic Entrance',
      score: '88% (Distinction)',
      maxScore: '100%',
      scoreFormat: 'Percentage',
      resultStatus: 'OFFICIAL',
      registrationDate: '2026-03-01T00:00:00.000Z',
      testDate: '2026-05-15T00:00:00.000Z',
      notes: 'China Scholastic Competency Assessment',
      additionalDetails: { testCenter: 'Almaty Center', registrationId: 'CSCA-9012' },
      isVerified: true,
    });
    expect(csca.testType).toBe(TestType.OTHER);
    expect(csca.name).toBe('CSCA');
    expect(csca.score).toBe('88% (Distinction)');
    expect(csca.resultStatus).toBe('OFFICIAL');
    expect(csca.isVerified).toBe(true);
    expect(csca.createdById).toBe(mentorActor.id);
    expect(
      db.activityLogs.some(
        (l) => l.actionType === 'TEST_SCORE_ADDED' && l.mentorId === 'men-1',
      ),
    ).toBe(true);

    // 3. Mentor adds a PLANNED HSK Level 5 exam with empty score (allowed for PLANNED!)
    const plannedHsk = await academicProfileService.addTestScore(mentorActor, 'stu-1', {
      name: 'HSK Level 5',
      examCategory: 'Language Proficiency',
      score: '',
      maxScore: '300',
      scoreFormat: 'Level / Score',
      resultStatus: 'PLANNED',
      registrationDate: '2026-08-01T00:00:00.000Z',
      testDate: '2026-09-20T00:00:00.000Z',
      additionalDetails: { targetScore: '240/300' },
    });
    expect(plannedHsk.resultStatus).toBe('PLANNED');
    expect(plannedHsk.score).toBe('');

    // 4. Mentor updates the planned HSK exam once results arrive
    const completedHsk = await academicProfileService.updateTestScore(
      mentorActor,
      'stu-1',
      plannedHsk.id,
      {
        score: '252',
        resultStatus: 'COMPLETED',
        isVerified: true,
      },
    );
    expect(completedHsk.score).toBe('252');
    expect(completedHsk.resultStatus).toBe('COMPLETED');
    expect(completedHsk.isVerified).toBe(true);

    // 5. Validation still protects standard numeric exams when completed, while rejecting empty score on COMPLETED
    expect(() =>
      validateStandardizedTestScore(TestType.IELTS, '12.5', { resultStatus: 'COMPLETED' }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateStandardizedTestScore(TestType.OTHER, '', { resultStatus: 'COMPLETED' }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateStandardizedTestScore(TestType.IELTS, '', { resultStatus: 'PLANNED' }),
    ).not.toThrow();

    // 6. Student cannot self-verify custom exams
    await expect(
      academicProfileService.addTestScore(studentActor, 'stu-1', {
        name: 'JLPT N2',
        score: '155/180',
        isVerified: true,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
