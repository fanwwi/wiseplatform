import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { GoalStatus, MilestoneStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { MilestoneReviewDecision } from './dto/goals.dto';
import { GoalsService } from './goals.service';

const curatorActor: AuthenticatedUser = {
  id: 'cur-u-1',
  email: 'curator@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Lead Curator',
  curatorProfileId: 'cur-p-1',
  studentProfileId: null,
  timezone: 'UTC',
};

const studentActor: AuthenticatedUser = {
  id: 'stu-u-1',
  email: 'student@wise.test',
  role: UserRole.STUDENT,
  fullName: 'Student One',
  curatorProfileId: null,
  studentProfileId: 'stu-p-1',
  timezone: 'UTC',
};

describe('GoalsService Milestones (Workflow, Approvals, Progress & Assignments)', () => {
  it('adds milestone with title, normalized links, and student-owned documents without increasing goal progress from draft checkbox', async () => {
    const createdPayloads: any[] = [];
    const goalUpdates: any[] = [];

    const txMock = {
      goalMilestone: {
        create: jest.fn(async ({ data }: any) => {
          createdPayloads.push(data);
          return {
            id: 'ms-1',
            goalId: data.goalId,
            title: data.title,
            status: data.status,
            links: data.links,
            isCompleted: data.isCompleted,
            assignments: [],
            attachments: [
              {
                id: 'att-1',
                documentId: 'doc-1',
                document: {
                  id: 'doc-1',
                  title: 'Essay Draft',
                  originalFileName: 'essay.pdf',
                  mimeType: 'application/pdf',
                  fileSizeBytes: BigInt(1024),
                  verificationStatus: 'PENDING',
                },
              },
            ],
            reviews: [],
          };
        }),
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'ms-1', status: MilestoneStatus.NOT_STARTED, archivedAt: null, assignments: [] },
          ]),
      },
      studentAssignment: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(async ({ data }: any) => ({ id: 'assign-1', ...data })),
      },
      deadline: {
        create: jest.fn().mockResolvedValue({ id: 'dl-1' }),
      },
      activityLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      goal: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(async ({ data }: any) => {
          goalUpdates.push(data);
          return data;
        }),
      },
      studentProfile: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'stu-u-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const prismaMock = {
      goal: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'goal-1',
          studentId: 'stu-p-1',
          curatorId: 'cur-p-1',
          status: GoalStatus.NOT_STARTED,
          archivedAt: null,
          milestones: [],
        }),
      },
      document: {
        findMany: jest.fn().mockResolvedValue([{ id: 'doc-1' }]),
      },
      $transaction: jest.fn(async (cb: any) => cb(txMock)),
    };

    const service = new GoalsService(
      prismaMock as any,
      { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
      { dispatch: jest.fn() } as any,
    );

    const res = await service.addMilestone(curatorActor, 'goal-1', {
      title: '  Write Essay Outline  ',
      isCompleted: true,
      links: [
        { title: 'Draft Doc', url: 'https://docs.google.com/document/d/1' },
        { title: 'Invalid', url: 'javascript:alert(1)' },
      ],
      documentIds: ['doc-1'],
      newAssignments: [{ title: 'Complete first essay outline' }],
    });

    expect(res.title).toBe('Write Essay Outline');
    expect(createdPayloads[0].status).toBe(MilestoneStatus.NOT_STARTED);
    expect(createdPayloads[0].isCompleted).toBe(true);
    expect(createdPayloads[0].links).toEqual([
      { title: 'Draft Doc', url: 'https://docs.google.com/document/d/1' },
    ]);
    expect(createdPayloads[0].attachments).toEqual({
      create: [{ documentId: 'doc-1' }],
    });
    // Draft checkbox NEVER increases goal progress; only APPROVED milestones do
    expect(goalUpdates[0].progressPercent).toBe(0);
  });

  it('rejects cross-student document attachments on milestones (IDOR prevention)', async () => {
    const service = new GoalsService(
      {
        goal: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'goal-1',
            studentId: 'stu-p-1',
            status: GoalStatus.IN_PROGRESS,
            archivedAt: null,
            milestones: [],
          }),
        },
        document: { findMany: jest.fn().mockResolvedValue([]) },
      } as any,
      { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
      { dispatch: jest.fn() } as any,
    );

    await expect(
      service.addMilestone(curatorActor, 'goal-1', {
        title: 'Title-only legacy milestone',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.addMilestone(curatorActor, 'goal-1', {
        title: 'Step 1',
        documentIds: ['foreign-doc-id'],
        newAssignments: [{ title: 'Step 1 Task' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows Student to toggle checkbox and update links/documents, while blocking title edit or completed-goal toggle', async () => {
    const deleteAttachments = jest.fn().mockResolvedValue({ count: 1 });
    const createAttachments = jest.fn().mockResolvedValue({ count: 1 });
    let goalStatus: GoalStatus = GoalStatus.IN_PROGRESS;
    const goalUpdates: any[] = [];

    const txMock = {
      goalMilestone: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ms-1',
          goalId: 'goal-1',
          status: MilestoneStatus.NOT_STARTED,
          isCompleted: false,
          archivedAt: null,
        }),
        update: jest.fn(async ({ data }: any) => ({
          id: 'ms-1',
          goalId: 'goal-1',
          title: 'Step 1',
          status: data.status ?? MilestoneStatus.IN_PROGRESS,
          isCompleted: data.isCompleted,
          links: data.links,
          assignments: [],
          attachments: [],
          reviews: [],
        })),
        findMany: jest.fn().mockResolvedValue([
          { id: 'ms-1', status: MilestoneStatus.IN_PROGRESS, archivedAt: null },
        ]),
      },
      goalMilestoneAttachment: {
        deleteMany: deleteAttachments,
        createMany: createAttachments,
      },
      goal: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(async ({ data }: any) => {
          goalUpdates.push(data);
          return data;
        }),
      },
      studentProfile: {
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const service = new GoalsService(
      {
        goal: {
          findUnique: jest.fn(async () => ({
            id: 'goal-1',
            studentId: 'stu-p-1',
            status: goalStatus,
            requireSequential: false,
            archivedAt: null,
            milestones: [],
          })),
        },
        document: { findMany: jest.fn().mockResolvedValue([{ id: 'doc-1' }]) },
        $transaction: jest.fn(async (cb: any) => cb(txMock)),
      } as any,
      { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
      { dispatch: jest.fn() } as any,
    );

    // Student cannot rename milestone title
    await expect(
      service.updateMilestone(studentActor, 'goal-1', 'ms-1', {
        title: 'Renamed by student',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Student can check checkbox + update links & documents without increasing goal progress
    const updated = await service.updateMilestone(studentActor, 'goal-1', 'ms-1', {
      isCompleted: true,
      links: [{ url: 'https://docs.google.com/document/d/abc' }],
      documentIds: ['doc-1'],
    });
    expect(updated.isCompleted).toBe(true);
    expect(goalUpdates[0].progressPercent).toBe(0);
    expect(deleteAttachments).toHaveBeenCalledWith({ where: { milestoneId: 'ms-1' } });
    expect(createAttachments).toHaveBeenCalledWith({
      data: [{ milestoneId: 'ms-1', documentId: 'doc-1' }],
    });

    // Completed goal blocks toggling milestone checkbox
    goalStatus = GoalStatus.COMPLETED;
    await expect(
      service.updateMilestone(studentActor, 'goal-1', 'ms-1', {
        isCompleted: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces full milestone submit -> revision -> resubmit -> approve workflow, prevents duplicate approvals, and updates goal & student progress', async () => {
    let msStatus: MilestoneStatus = MilestoneStatus.IN_PROGRESS;
    let msRevisionCount = 0;
    let goalProgress = 0;
    const reviewHistory: any[] = [];
    const dispatchMock = jest.fn().mockResolvedValue({});

    const milestoneRow = () => ({
      id: 'ms-1',
      goalId: 'goal-1',
      curatorId: 'cur-p-1',
      title: 'Milestone 1',
      status: msStatus,
      isCompleted: msStatus === MilestoneStatus.APPROVED,
      completedAt: null,
      links: [],
      submissionNote: 'Draft ready',
      revisionCount: msRevisionCount,
      archivedAt: null,
      curator: { id: 'cur-p-1', user: { id: 'cur-u-1', fullName: 'Lead Curator' } },
      assignments: [],
      attachments: [],
      reviews: reviewHistory,
    });

    const txMock = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      goalMilestone: {
        findFirst: jest.fn(async () => milestoneRow()),
        updateMany: jest.fn(async ({ where, data }: any) => {
          if (where.status?.notIn?.includes(msStatus)) return { count: 0 };
          if (where.status?.not === msStatus) return { count: 0 };
          msStatus = data.status;
          if (data.revisionCount?.increment) {
            msRevisionCount += data.revisionCount.increment;
          }
          return { count: 1 };
        }),
        findUniqueOrThrow: jest.fn(async () => milestoneRow()),
        findMany: jest.fn(async () => [
          { id: 'ms-1', status: msStatus, archivedAt: null },
          { id: 'ms-2', status: MilestoneStatus.NOT_STARTED, archivedAt: null },
        ]),
      },
      milestoneReview: {
        create: jest.fn(async ({ data }: any) => {
          reviewHistory.push({ id: `rev-${reviewHistory.length + 1}`, ...data });
          return data;
        }),
      },
      goal: {
        findMany: jest.fn(async () => [
          {
            id: 'goal-1',
            weight: 100,
            status: GoalStatus.IN_PROGRESS,
            archivedAt: null,
            milestones: [
              { id: 'ms-1', status: msStatus, archivedAt: null },
              { id: 'ms-2', status: MilestoneStatus.NOT_STARTED, archivedAt: null },
            ],
          },
        ]),
        update: jest.fn(async ({ data }: any) => {
          if (data.progressPercent !== undefined) goalProgress = data.progressPercent;
          return data;
        }),
      },
      studentProfile: {
        findUnique: jest.fn().mockResolvedValue({ userId: 'stu-u-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      activityLog: { create: jest.fn().mockResolvedValue({}) },
    };

    const prismaMock = {
      goal: {
        findUnique: jest.fn(async () => ({
          id: 'goal-1',
          studentId: 'stu-p-1',
          curatorId: 'cur-p-1',
          title: 'Goal A',
          status: GoalStatus.IN_PROGRESS,
          requireSequential: true,
          archivedAt: null,
          milestones: [milestoneRow(), { id: 'ms-2', status: MilestoneStatus.NOT_STARTED }],
        })),
      },
      studentProfile: {
        findUnique: jest.fn().mockResolvedValue({
          user: { fullName: 'Student One' },
          curatorAssignments: [{ curator: { userId: 'cur-u-1' } }],
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(txMock)),
    };

    const ownershipMock = {
      assertCanWriteStudent: jest.fn(async (actor: AuthenticatedUser, _sid: string, allowSelf: boolean) => {
        if (!allowSelf && actor.role === UserRole.STUDENT) {
          throw new ForbiddenException('Students cannot review.');
        }
      }),
    };

    const service = new GoalsService(
      prismaMock as any,
      ownershipMock as any,
      { dispatch: dispatchMock } as any,
    );

    // Sequential lock prevents submitting ms-2 before ms-1 is approved
    await expect(
      service.submitMilestone(studentActor, 'goal-1', 'ms-2', {
        submissionNote: 'Trying to skip ahead',
      }),
    ).rejects.toThrow(ConflictException);

    // Student submits ms-1 -> SUBMITTED; goal progress stays 0%
    const sub1 = await service.submitMilestone(studentActor, 'goal-1', 'ms-1', {
      submissionNote: 'Attempt 1',
    });
    expect(sub1.status).toBe(MilestoneStatus.SUBMITTED);
    expect(goalProgress).toBe(0);

    // Duplicate submit is blocked
    await expect(
      service.submitMilestone(studentActor, 'goal-1', 'ms-1', {
        submissionNote: 'Duplicate click',
      }),
    ).rejects.toThrow(ConflictException);

    // Student cannot review/approve own milestone
    await expect(
      service.reviewMilestone(studentActor, 'goal-1', 'ms-1', {
        decision: MilestoneReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Curator requests revision without feedback -> BadRequestException
    await expect(
      service.reviewMilestone(curatorActor, 'goal-1', 'ms-1', {
        decision: MilestoneReviewDecision.NEEDS_REVISION,
        feedback: '   ',
      }),
    ).rejects.toThrow(BadRequestException);

    // Curator requests revision with feedback -> NEEDS_REVISION, progress still 0%
    const rev1 = await service.reviewMilestone(curatorActor, 'goal-1', 'ms-1', {
      decision: MilestoneReviewDecision.NEEDS_REVISION,
      feedback: 'Please add your latest essay link.',
    });
    expect(rev1.milestone.status).toBe(MilestoneStatus.NEEDS_REVISION);
    expect(rev1.goalProgressPercent).toBe(0);

    // Curator cannot approve while NEEDS_REVISION without student resubmission
    await expect(
      service.reviewMilestone(curatorActor, 'goal-1', 'ms-1', {
        decision: MilestoneReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ConflictException);

    // Student resubmits -> SUBMITTED
    const sub2 = await service.submitMilestone(studentActor, 'goal-1', 'ms-1', {
      submissionNote: 'Added essay link',
    });
    expect(sub2.status).toBe(MilestoneStatus.SUBMITTED);

    // Curator approves -> APPROVED, goalProgress = 50% (1 of 2 milestones approved)
    const appRes = await service.reviewMilestone(curatorActor, 'goal-1', 'ms-1', {
      decision: MilestoneReviewDecision.APPROVED,
      feedback: 'Looks great!',
    });
    expect(appRes.milestone.status).toBe(MilestoneStatus.APPROVED);
    expect(appRes.goalProgressPercent).toBe(50);
    expect(appRes.weightedProgressPercent).toBe(50);

    // Duplicate approval is rejected with 409 Conflict
    await expect(
      service.reviewMilestone(curatorActor, 'goal-1', 'ms-1', {
        decision: MilestoneReviewDecision.APPROVED,
      }),
    ).rejects.toThrow(ConflictException);

    // Student cannot re-submit an already approved milestone
    await expect(
      service.submitMilestone(studentActor, 'goal-1', 'ms-1', {
        submissionNote: 'Re-submitting approved',
      }),
    ).rejects.toThrow(ConflictException);

    // Complete review history preserved (4 entries: SUBMITTED, NEEDS_REVISION, SUBMITTED, APPROVED)
    expect(reviewHistory).toHaveLength(4);
    expect(reviewHistory.map((r) => r.action)).toEqual([
      'SUBMITTED',
      'NEEDS_REVISION',
      'SUBMITTED',
      'APPROVED',
    ]);
  });
});
