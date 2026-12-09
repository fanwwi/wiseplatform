import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { GoalStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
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

describe('GoalsService Milestones (Title, Checkbox, Links & Documents)', () => {
  it('adds milestone with title, isCompleted checkbox, normalized links, and student-owned documents', async () => {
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
          };
        }),
        findMany: jest.fn().mockResolvedValue([{ isCompleted: true }]),
      },
      goal: {
        update: jest.fn(async ({ data }: any) => {
          goalUpdates.push(data);
          return data;
        }),
      },
    };

    const prismaMock = {
      goal: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'goal-1',
          studentId: 'stu-p-1',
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
    });

    expect(res.title).toBe('Write Essay Outline');
    expect(createdPayloads[0].isCompleted).toBe(true);
    expect(createdPayloads[0].links).toEqual([
      { title: 'Draft Doc', url: 'https://docs.google.com/document/d/1' },
    ]);
    expect(createdPayloads[0].attachments).toEqual({
      create: [{ documentId: 'doc-1' }],
    });
    expect(goalUpdates[0].progressPercent).toBe(100);
    expect(goalUpdates[0].status).toBe(GoalStatus.IN_PROGRESS);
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
        title: 'Step 1',
        documentIds: ['foreign-doc-id'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows Student to toggle checkbox and update links/documents, while blocking title edit or completed-goal toggle', async () => {
    const deleteAttachments = jest.fn().mockResolvedValue({ count: 1 });
    const createAttachments = jest.fn().mockResolvedValue({ count: 1 });
    let goalStatus: GoalStatus = GoalStatus.IN_PROGRESS;

    const txMock = {
      goalMilestone: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ms-1',
          goalId: 'goal-1',
          isCompleted: false,
          archivedAt: null,
        }),
        update: jest.fn(async ({ data }: any) => ({
          id: 'ms-1',
          goalId: 'goal-1',
          title: 'Step 1',
          isCompleted: data.isCompleted,
          links: data.links,
          assignments: [],
          attachments: [],
        })),
        findMany: jest.fn().mockResolvedValue([{ isCompleted: true }]),
      },
      goalMilestoneAttachment: {
        deleteMany: deleteAttachments,
        createMany: createAttachments,
      },
      goal: { update: jest.fn().mockResolvedValue({}) },
    };

    const service = new GoalsService(
      {
        goal: {
          findUnique: jest.fn(async () => ({
            id: 'goal-1',
            studentId: 'stu-p-1',
            status: goalStatus,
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

    // Student can check checkbox + update links & documents
    const updated = await service.updateMilestone(studentActor, 'goal-1', 'ms-1', {
      isCompleted: true,
      links: [{ url: 'https://docs.google.com/document/d/abc' }],
      documentIds: ['doc-1'],
    });
    expect(updated.isCompleted).toBe(true);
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
});
