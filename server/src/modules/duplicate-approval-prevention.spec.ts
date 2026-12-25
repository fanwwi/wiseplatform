import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  AssignmentStatus,
  CollegeListStatus,
  GoalStatus,
  RequirementReviewStatus,
  RequirementStatus,
  ReviewDecision,
  StudentRequestStatus,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ApplicationsService } from './applications/applications.service';
import {
  ApplicationReadinessStatus,
  RequirementReviewDecision,
} from './applications/dto/applications.dto';
import { AssignmentsService } from './assignments/assignments.service';
import { DocumentsService } from './documents/documents.service';
import { GoalReviewDecision } from './goals/dto/goals.dto';
import { GoalsService } from './goals/goals.service';
import { StudentRequestReviewDecision } from './requests/dto/requests.dto';
import { RequestsService } from './requests/requests.service';
import { AcademicProfileService } from './students/academic-profile.service';

const curatorActor: AuthenticatedUser = {
  id: 'cur-user-1',
  email: 'curator@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Lead Curator',
  curatorProfileId: 'cur-prof-1',
  studentProfileId: null,
  timezone: 'UTC',
};

const studentActor: AuthenticatedUser = {
  id: 'stu-user-1',
  email: 'student@wise.test',
  role: UserRole.STUDENT,
  fullName: 'Student One',
  curatorProfileId: null,
  studentProfileId: 'stu-prof-1',
  timezone: 'UTC',
};

describe('Duplicate Approvals & Concurrent Status Transition Protection', () => {
  describe('1. AssignmentsService.createReview & Pending Review Queue', () => {
    function buildAssignmentTestHarness(initialStatus: AssignmentStatus) {
      let currentStatus = initialStatus;
      let revisionCount = 0;
      const reviews: any[] = [];
      const activityLogs: any[] = [];
      const notificationsDispatch = jest.fn().mockResolvedValue({});

      const assignmentRow = () => ({
        id: 'assign-1',
        studentId: 'stu-prof-1',
        curatorId: 'cur-prof-1',
        title: 'Common App Essay Draft 1',
        status: currentStatus,
        revisionCount,
        archivedAt: null,
        actualSubmittedAt: new Date('2026-10-01T10:00:00.000Z'),
        student: { userId: 'stu-user-1' },
        submissions: [{ id: 'sub-1', attemptNumber: 1, submittedAt: new Date() }],
      });

      const txMock = {
        studentProfile: { update: jest.fn().mockResolvedValue({}) },
        studentAssignment: {
          updateMany: jest.fn(async ({ where, data }: any) => {
            if (
              where.id === 'assign-1' &&
              currentStatus !== AssignmentStatus.APPROVED
            ) {
              currentStatus = data.status;
              if (data.revisionCount?.increment) {
                revisionCount += data.revisionCount.increment;
              }
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            ...assignmentRow(),
            reviews,
          })),
        },
        assignmentReview: {
          create: jest.fn(async ({ data }: any) => {
            const rev = { id: `rev-${reviews.length + 1}`, ...data };
            reviews.push(rev);
            return rev;
          }),
        },
        deadline: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        activityLog: {
          create: jest.fn(async ({ data }: any) => {
            activityLogs.push(data);
            return data;
          }),
        },
      };

      const prismaMock = {
        studentAssignment: {
          findUniqueOrThrow: jest.fn(async () => assignmentRow()),
        },
        assignmentSubmission: {
          findFirst: jest.fn().mockResolvedValue({ id: 'sub-1' }),
        },
        $transaction: jest.fn(async (cb: any) => cb(txMock)),
      };

      const ownershipMock = {
        assertCanAccessAssignment: jest.fn().mockResolvedValue({ id: 'assign-1' }),
      };

      const service = new AssignmentsService(
        prismaMock as any,
        ownershipMock as any,
        { dispatch: notificationsDispatch } as any,
      );

      return {
        service,
        ownershipMock,
        txMock,
        reviews,
        activityLogs,
        notificationsDispatch,
        getStatus: () => currentStatus,
      };
    }

    it('approves SUBMITTED once, rejects second APPROVED attempt, rejects post-approval REVISION_REQUIRED, and emits zero duplicate side effects', async () => {
      const h = buildAssignmentTestHarness(AssignmentStatus.SUBMITTED);

      const first = await h.service.createReview(curatorActor, 'assign-1', {
        decision: ReviewDecision.APPROVED,
        feedback: 'Great essay!',
      });
      expect(first.assignment.status).toBe(AssignmentStatus.APPROVED);
      expect(h.reviews).toHaveLength(1);
      expect(h.activityLogs).toHaveLength(1);
      expect(h.notificationsDispatch).toHaveBeenCalledTimes(1);

      await expect(
        h.service.createReview(curatorActor, 'assign-1', {
          decision: ReviewDecision.APPROVED,
          feedback: 'Duplicate click',
        }),
      ).rejects.toThrow(ConflictException);

      await expect(
        h.service.createReview(curatorActor, 'assign-1', {
          decision: ReviewDecision.REVISION_REQUIRED,
          feedback: 'Trying invalid rollback after approval',
        }),
      ).rejects.toThrow(ConflictException);

      expect(h.reviews).toHaveLength(1);
      expect(h.activityLogs).toHaveLength(1);
      expect(h.notificationsDispatch).toHaveBeenCalledTimes(1);
    });

    it('handles two simultaneous concurrent approvals atomically with exactly one success and one ConflictException', async () => {
      const h = buildAssignmentTestHarness(AssignmentStatus.SUBMITTED);

      const results = await Promise.allSettled([
        h.service.createReview(curatorActor, 'assign-1', {
          decision: ReviewDecision.APPROVED,
          feedback: 'Reviewer A',
        }),
        h.service.createReview(curatorActor, 'assign-1', {
          decision: ReviewDecision.APPROVED,
          feedback: 'Reviewer B',
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(ConflictException);
      expect(h.reviews).toHaveLength(1);
      expect(h.activityLogs).toHaveLength(1);
      expect(h.notificationsDispatch).toHaveBeenCalledTimes(1);
    });

    it('blocks unauthorized users from approving an assignment', async () => {
      const h = buildAssignmentTestHarness(AssignmentStatus.SUBMITTED);
      h.ownershipMock.assertCanAccessAssignment.mockRejectedValueOnce(
        new ForbiddenException('Forbidden'),
      );

      await expect(
        h.service.createReview(studentActor, 'assign-1', {
          decision: ReviewDecision.APPROVED,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(h.notificationsDispatch).not.toHaveBeenCalled();
    });

    it('pendingReview summary counts only SUBMITTED and UNDER_REVIEW and excludes APPROVED and REVISION_REQUIRED', async () => {
      const future = new Date(Date.now() + 7 * 86_400_000);
      const summaryRows = [
        { status: AssignmentStatus.SUBMITTED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.SUBMITTED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.UNDER_REVIEW, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.REVISION_REQUIRED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.REVISION_REQUIRED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.REVISION_REQUIRED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.REVISION_REQUIRED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.APPROVED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.APPROVED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.APPROVED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.APPROVED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
        { status: AssignmentStatus.APPROVED, currentDeadlineAt: future, creatorRole: UserRole.CURATOR },
      ];
      const findManyMock = jest.fn().mockImplementation((args?: any) => {
        if (args?.select) {
          return Promise.resolve(summaryRows);
        }
        return Promise.resolve([
          {
            id: 'assign-sub',
            studentId: 'stu-prof-1',
            status: AssignmentStatus.SUBMITTED,
            currentDeadlineAt: future,
            creatorRole: UserRole.CURATOR,
          },
        ]);
      });
      const prismaMock = {
        studentAssignment: {
          findMany: findManyMock,
          count: jest.fn().mockResolvedValue(1),
          groupBy: jest.fn().mockResolvedValue([]),
        },
      };
      const ownershipMock = {
        getAssignedStudentRoleMap: jest
          .fn()
          .mockResolvedValue(new Map([['stu-prof-1', 'PRIMARY']])),
        getAccessibleStudentAssignmentScope: jest.fn().mockResolvedValue({
          userId: curatorActor.id,
          role: curatorActor.role,
          curatorProfileId: curatorActor.curatorProfileId,
          mentorProfileId: null,
          studentProfileId: null,
          assignedStudentIds: ['stu-prof-1'],
          writableStudentIds: ['stu-prof-1'],
          curatorRoleMap: new Map([['stu-prof-1', 'PRIMARY']]),
          mentorAssignedSet: new Set(),
          assignmentWhere: { studentId: { in: ['stu-prof-1'] } },
          isEmpty: false,
        }),
      };
      const service = new AssignmentsService(
        prismaMock as any,
        ownershipMock as any,
        { dispatch: jest.fn() } as any,
      );

      const res = await service.findAll(curatorActor, {
        status: AssignmentStatus.SUBMITTED,
      } as any);

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({ status: AssignmentStatus.SUBMITTED }),
            ]),
          }),
        }),
      );
      expect(res.summary.pendingReview).toBe(3); // 2 SUBMITTED + 1 UNDER_REVIEW (excludes REVISION_REQUIRED & APPROVED)
      expect(res.summary.approved).toBe(5);
      expect(res.summary.revisionRequired).toBe(4);
    });
  });

  describe('2. DocumentsService.update (Document Verification)', () => {
    function buildDocumentHarness() {
      let currentStatus: VerificationStatus = VerificationStatus.PENDING;
      const activityLogs: any[] = [];

      const docRow = () => ({
        id: 'doc-1',
        studentId: 'stu-prof-1',
        title: 'Official Transcript',
        documentType: 'TRANSCRIPT',
        verificationStatus: currentStatus,
        storageProvider: 'local',
        archivedAt: null,
        fileSizeBytes: BigInt(1024),
      });

      const txMock = {
        document: {
          updateMany: jest.fn(async ({ where, data }: any) => {
            if (
              where.id === 'doc-1' &&
              currentStatus !== VerificationStatus.VERIFIED
            ) {
              currentStatus = data.verificationStatus;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => docRow()),
        },
        activityLog: {
          create: jest.fn(async ({ data }: any) => {
            activityLogs.push(data);
            return data;
          }),
        },
      };

      const service = new DocumentsService(
        {
          document: { findFirst: jest.fn(async () => docRow()) },
          $transaction: jest.fn(async (cb: any) => cb(txMock)),
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { isConfigured: () => false } as any,
      );

      return { service, activityLogs };
    }

    it('rejects duplicate VERIFIED -> VERIFIED and concurrent verification race', async () => {
      const { service, activityLogs } = buildDocumentHarness();

      const results = await Promise.allSettled([
        service.update(curatorActor, 'doc-1', {
          verificationStatus: VerificationStatus.VERIFIED,
        }),
        service.update(curatorActor, 'doc-1', {
          verificationStatus: VerificationStatus.VERIFIED,
        }),
      ]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(activityLogs).toHaveLength(1);

      await expect(
        service.update(curatorActor, 'doc-1', {
          verificationStatus: VerificationStatus.REJECTED,
        }),
      ).rejects.toThrow(ConflictException);
      expect(activityLogs).toHaveLength(1);
    });
  });

  describe('3. GoalsService.reviewGoal', () => {
    it('allows only one atomic approval to COMPLETED and blocks duplicate approval or post-approval revision', async () => {
      let currentStatus: GoalStatus = GoalStatus.READY_FOR_REVIEW;
      const historyRows: any[] = [];
      const activityLogs: any[] = [];
      const dispatch = jest.fn().mockResolvedValue({});

      const goalRow = () => ({
        id: 'goal-1',
        studentId: 'stu-prof-1',
        title: 'Finish SAT 1500+',
        status: currentStatus,
        progressPercent: 90,
        weight: 25,
        planVersion: 1,
        archivedAt: null,
        milestones: [],
      });

      const txMock = {
        goal: {
          updateMany: jest.fn(async ({ data }: any) => {
            if (currentStatus !== GoalStatus.COMPLETED) {
              currentStatus = data.status;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findMany: jest.fn().mockResolvedValue([
            { id: 'goal-1', weight: 25, status: GoalStatus.COMPLETED, archivedAt: null },
          ]),
          findUniqueOrThrow: jest.fn(async () => goalRow()),
        },
        studentProfile: {
          findUnique: jest.fn().mockResolvedValue({ userId: 'stu-user-1' }),
          update: jest.fn().mockResolvedValue({}),
        },
        goalHistory: {
          create: jest.fn(async ({ data }: any) => {
            historyRows.push(data);
            return data;
          }),
        },
        activityLog: {
          create: jest.fn(async ({ data }: any) => {
            activityLogs.push(data);
            return data;
          }),
        },
      };

      const service = new GoalsService(
        {
          goal: { findUnique: jest.fn(async () => goalRow()) },
          $transaction: jest.fn(async (cb: any) => cb(txMock)),
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch } as any,
      );

      const concurrent = await Promise.allSettled([
        service.reviewGoal(curatorActor, 'goal-1', {
          decision: GoalReviewDecision.APPROVED,
          feedback: 'Well done',
        }),
        service.reviewGoal(curatorActor, 'goal-1', {
          decision: GoalReviewDecision.APPROVED,
          feedback: 'Second try',
        }),
      ]);

      expect(concurrent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(concurrent.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(historyRows).toHaveLength(1);
      expect(activityLogs).toHaveLength(1);
      expect(dispatch).toHaveBeenCalledTimes(1);

      await expect(
        service.reviewGoal(curatorActor, 'goal-1', {
          decision: GoalReviewDecision.REVISION_REQUIRED,
          feedback: 'Reopen attempt',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('4. RequestsService.review & resubmit', () => {
    it('permits one atomic approval, rejects repeat review & concurrent review, and blocks student resubmit once APPROVED', async () => {
      let currentStatus: StudentRequestStatus = StudentRequestStatus.PENDING_REVIEW;
      const activityLogs: any[] = [];
      const dispatch = jest.fn().mockResolvedValue({});

      const reqRow = () => ({
        id: 'req-1',
        studentId: 'stu-prof-1',
        title: 'Essay review',
        status: currentStatus,
        links: [],
        attachments: [],
        archivedAt: null,
        student: { id: 'stu-prof-1', userId: 'stu-user-1', user: { fullName: 'Student' }, curatorAssignments: [] },
      });

      const txMock = {
        studentRequest: {
          updateMany: jest.fn(async ({ data }: any) => {
            if (currentStatus !== StudentRequestStatus.APPROVED) {
              currentStatus = data.status;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => reqRow()),
        },
        activityLog: {
          create: jest.fn(async ({ data }: any) => {
            activityLogs.push(data);
            return data;
          }),
        },
      };

      const service = new RequestsService(
        {
          studentRequest: { findFirst: jest.fn(async () => reqRow()) },
          $transaction: jest.fn(async (cb: any) => cb(txMock)),
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch } as any,
      );

      const concurrent = await Promise.allSettled([
        service.review(curatorActor, 'req-1', {
          decision: StudentRequestReviewDecision.APPROVED,
          feedback: 'Looks ready!',
        }),
        service.review(curatorActor, 'req-1', {
          decision: StudentRequestReviewDecision.APPROVED,
          feedback: 'Duplicate approve',
        }),
      ]);

      expect(concurrent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(concurrent.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(activityLogs).toHaveLength(1);
      expect(dispatch).toHaveBeenCalledTimes(1);

      await expect(
        service.resubmit(studentActor, 'req-1', { description: 'Try change after approval' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('5. ApplicationsService (College List, Requirement & Readiness)', () => {
    it('locks College List, Requirement, and Readiness after approval and handles concurrent requests atomically', async () => {
      let collegeListStatus: CollegeListStatus = CollegeListStatus.PENDING_REVIEW;
      let reqStatus: RequirementStatus = RequirementStatus.SUBMITTED;
      let reqReviewStatus: RequirementReviewStatus = RequirementReviewStatus.PENDING_REVIEW;
      let readinessStatus = ApplicationReadinessStatus.READY_FOR_REVIEW;
      const activityLogs: any[] = [];
      const dispatch = jest.fn().mockResolvedValue({});

      const txMock = {
        studentProfile: {
          updateMany: jest.fn(async ({ data }: any) => {
            if (collegeListStatus !== CollegeListStatus.APPROVED) {
              collegeListStatus = data.collegeListStatus;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'stu-prof-1',
            userId: 'stu-user-1',
            collegeListStatus,
          })),
        },
        applicationRequirement: {
          updateMany: jest.fn(async ({ data }: any) => {
            if (
              reqStatus !== RequirementStatus.COMPLETED &&
              reqReviewStatus !== RequirementReviewStatus.APPROVED
            ) {
              reqStatus = data.status;
              reqReviewStatus = data.reviewStatus;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'req-app-1',
            title: 'Recommendation Letter',
            status: reqStatus,
            reviewStatus: reqReviewStatus,
          })),
        },
        universityApplication: {
          updateMany: jest.fn(async ({ data }: any) => {
            if (readinessStatus !== ApplicationReadinessStatus.READY_TO_SUBMIT) {
              readinessStatus = data.readinessStatus;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'app-1',
            studentId: 'stu-prof-1',
            readinessStatus,
            requirements: [],
          })),
        },
        activityLog: {
          create: jest.fn(async ({ data }: any) => {
            activityLogs.push(data);
            return data;
          }),
        },
      };

      const prismaMock = {
        studentProfile: {
          findFirst: jest.fn(async () => ({ id: 'stu-prof-1', collegeListStatus })),
        },
        universityApplication: {
          findUnique: jest.fn(async () => ({
            id: 'app-1',
            studentId: 'stu-prof-1',
            archivedAt: null,
            readinessStatus,
          })),
        },
        applicationRequirement: {
          findFirst: jest.fn(async () => ({
            id: 'req-app-1',
            applicationId: 'app-1',
            status: reqStatus,
            reviewStatus: reqReviewStatus,
            archivedAt: null,
          })),
        },
        $transaction: jest.fn(async (cb: any) => cb(txMock)),
      };

      const service = new ApplicationsService(
        prismaMock as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch } as any,
      );

      // College list concurrent approval
      const clRes = await Promise.allSettled([
        service.reviewCollegeList(curatorActor, 'stu-prof-1', {
          decision: RequirementReviewDecision.APPROVED,
          feedback: 'Balanced list',
        }),
        service.reviewCollegeList(curatorActor, 'stu-prof-1', {
          decision: RequirementReviewDecision.APPROVED,
          feedback: 'Duplicate',
        }),
      ]);
      expect(clRes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(clRes.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(dispatch).toHaveBeenCalledTimes(1);

      // Requirement duplicate approval
      await service.reviewRequirement(curatorActor, 'app-1', 'req-app-1', {
        decision: RequirementReviewDecision.APPROVED,
      });
      await expect(
        service.reviewRequirement(curatorActor, 'app-1', 'req-app-1', {
          decision: RequirementReviewDecision.APPROVED,
        }),
      ).rejects.toThrow(ConflictException);

      // Readiness duplicate READY_TO_SUBMIT
      await service.reviewReadiness(curatorActor, 'app-1', {
        readinessStatus: ApplicationReadinessStatus.READY_TO_SUBMIT,
      });
      await expect(
        service.reviewReadiness(curatorActor, 'app-1', {
          readinessStatus: ApplicationReadinessStatus.READY_TO_SUBMIT,
        }),
      ).rejects.toThrow(ConflictException);

      expect(activityLogs).toHaveLength(2); // 1 College List + 1 Requirement
    });
  });

  describe('6. AcademicProfileService Verification Guards', () => {
    it('prevents concurrent or repeat verification of academic records and test scores', async () => {
      let recVerified: VerificationStatus = VerificationStatus.PENDING;
      let scoreVerified = false;

      const txMock = {
        studentProfile: { update: jest.fn().mockResolvedValue({}) },
        academicRecord: {
          findFirst: jest.fn(async () => ({
            id: 'rec-1',
            studentId: 'stu-prof-1',
            term: 'Fall 2026',
            academicYear: '2026-2027',
            gpa: '3.9',
            gradingScale: '4.0',
            classRank: null,
            verificationStatus: recVerified,
          })),
          updateMany: jest.fn(async ({ data }: any) => {
            if (recVerified !== VerificationStatus.VERIFIED) {
              recVerified = data.verificationStatus;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'rec-1',
            term: 'Fall 2026',
            verificationStatus: recVerified,
            history: [],
          })),
        },
        testScore: {
          updateMany: jest.fn(async ({ data }: any) => {
            if (!scoreVerified) {
              scoreVerified = data.isVerified;
              return { count: 1 };
            }
            return { count: 0 };
          }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'ts-1',
            isVerified: scoreVerified,
          })),
        },
        academicRecordHistory: { create: jest.fn().mockResolvedValue({}) },
        activityLog: { create: jest.fn().mockResolvedValue({}) },
      };

      const service = new AcademicProfileService(
        {
          testScore: {
            findFirst: jest.fn(async () => ({
              id: 'ts-1',
              studentId: 'stu-prof-1',
              testType: 'SAT',
              score: '1520',
              isVerified: scoreVerified,
            })),
          },
          $transaction: jest.fn(async (cb: any) => cb(txMock)),
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
      );

      const recConcurrent = await Promise.allSettled([
        service.updateAcademicRecord(curatorActor, 'stu-prof-1', 'rec-1', {
          verificationStatus: VerificationStatus.VERIFIED,
        }),
        service.updateAcademicRecord(curatorActor, 'stu-prof-1', 'rec-1', {
          verificationStatus: VerificationStatus.VERIFIED,
        }),
      ]);
      expect(recConcurrent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(recConcurrent.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(txMock.activityLog.create).toHaveBeenCalledTimes(1);

      const scoreConcurrent = await Promise.allSettled([
        service.updateTestScore(curatorActor, 'stu-prof-1', 'ts-1', {
          isVerified: true,
        }),
        service.updateTestScore(curatorActor, 'stu-prof-1', 'ts-1', {
          isVerified: true,
        }),
      ]);
      expect(scoreConcurrent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(scoreConcurrent.filter((r) => r.status === 'rejected')).toHaveLength(1);
    });
  });
});
