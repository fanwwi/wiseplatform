import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  NotificationEventType,
  PriorityLevel,
  ResourceVisibility,
  ReviewDecision,
  UserRole,
} from '@prisma/client';
import { calculateGoalProgressFromMilestones } from '../common/utils/goal-progress.util';
import { AssignmentTemplatesService } from './assignments/assignment-templates.service';
import { AssignmentsService } from './assignments/assignments.service';
import { GoalsService } from './goals/goals.service';
import { StudentGroupsService } from './students/student-groups.service';
import { SubmissionsService } from './submissions/submissions.service';

const adminActor: any = {
  id: 'admin-1',
  role: UserRole.ADMIN,
  fullName: 'Admin User',
  curatorProfileId: null,
  studentProfileId: null,
};

const curatorActor: any = {
  id: 'cur-u-1',
  role: UserRole.CURATOR,
  fullName: 'Curator One',
  curatorProfileId: 'cur-1',
  studentProfileId: null,
};

const studentActor: any = {
  id: 'stu-u-1',
  role: UserRole.STUDENT,
  fullName: 'Student One',
  curatorProfileId: null,
  studentProfileId: 'stu-1',
};

describe('Phase 3 — Task Milestones, Custom Templates, Colored Subgroups, First-Submission Check & Task Bank Filters', () => {
  describe('Features 7 & 8 — Task-based Milestones & Editable Tasks (Template vs Existing)', () => {
    it('rejects creating a milestone without any tasks', async () => {
      const goalsService = new GoalsService(
        {
          goal: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'goal-1',
              studentId: 'stu-1',
              status: 'NOT_STARTED',
              archivedAt: null,
              milestones: [],
            }),
          },
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch: jest.fn() } as any,
      );

      await expect(
        goalsService.addMilestone(curatorActor, 'goal-1', {
          title: 'Obsolete Empty Milestone',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates independent task snapshot when customizing a template without mutating the source template', async () => {
      const templateUpdate = jest.fn();
      const createdAssignments: any[] = [];
      const sourceTemplate = {
        id: 'tpl-1',
        title: 'Original Template Title',
        description: 'Orig desc',
        instructions: 'Orig instructions',
        categoryId: 'cat-1',
        priority: PriorityLevel.MEDIUM,
        submissionFormat: 'PDF',
        defaultDays: 10,
        visibility: ResourceVisibility.PUBLISHED,
        createdById: 'admin-1',
        checklist: ['Item A', 'Item B'],
        archivedAt: null,
        versions: [{ id: 'tpl-ver-1', versionNumber: 1 }],
      };

      const txMock: any = {
        goalMilestone: {
          create: jest.fn(async ({ data }: any) => ({
            id: 'ms-1',
            ...data,
            assignments: [],
            attachments: [],
            reviews: [],
          })),
          findMany: jest.fn().mockResolvedValue([
            { id: 'ms-1', status: 'NOT_STARTED', archivedAt: null, assignments: [{ id: 'a-1', status: 'ASSIGNED', archivedAt: null }] },
          ]),
          findUnique: jest.fn(async () => ({ id: 'ms-1', assignments: createdAssignments })),
        },
        assignmentTemplate: {
          findMany: jest.fn().mockResolvedValue([sourceTemplate]),
          update: templateUpdate,
        },
        studentAssignment: {
          count: jest.fn().mockResolvedValue(0),
          create: jest.fn(async ({ data }: any) => {
            const row = { id: 'assign-snap-1', ...data };
            createdAssignments.push(row);
            return row;
          }),
        },
        deadline: { create: jest.fn().mockResolvedValue({}) },
        activityLog: { create: jest.fn().mockResolvedValue({}) },
        goal: {
          findUnique: jest.fn().mockResolvedValue({ status: 'NOT_STARTED' }),
          findMany: jest.fn().mockResolvedValue([]),
          update: jest.fn().mockResolvedValue({}),
        },
        studentProfile: {
          findUnique: jest.fn().mockResolvedValue({ userId: 'stu-u-1' }),
          update: jest.fn().mockResolvedValue({}),
        },
      };

      const goalsService = new GoalsService(
        {
          goal: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'goal-1',
              studentId: 'stu-1',
              curatorId: 'cur-1',
              status: 'NOT_STARTED',
              archivedAt: null,
              milestones: [],
            }),
          },
          $transaction: jest.fn(async (cb: any) => cb(txMock)),
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch: jest.fn().mockResolvedValue({}) } as any,
      );

      await goalsService.addMilestone(curatorActor, 'goal-1', {
        title: 'Essay Milestone',
        newAssignments: [
          {
            templateId: 'tpl-1',
            title: 'Customized For Student Essay',
            instructions: 'Custom tailored prompt',
            priority: PriorityLevel.HIGH,
          },
        ],
      });

      expect(createdAssignments).toHaveLength(1);
      expect(createdAssignments[0]).toMatchObject({
        templateId: 'tpl-1',
        templateVersionId: 'tpl-ver-1',
        title: 'Customized For Student Essay',
        instructions: 'Custom tailored prompt',
        priority: PriorityLevel.HIGH,
      });
      // Source template MUST never be mutated
      expect(templateUpdate).not.toHaveBeenCalled();
      expect(sourceTemplate.title).toBe('Original Template Title');
    });

    it('reorders and edits existing tasks in place while blocking edits to already-approved tasks', async () => {
      const taskUpdates: any[] = [];
      const orderUpdates: any[] = [];
      const txMock: any = {
        goalMilestone: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'ms-1',
            goalId: 'goal-1',
            status: 'IN_PROGRESS',
            archivedAt: null,
          }),
          update: jest.fn().mockResolvedValue({ id: 'ms-1', title: 'Updated MS' }),
          findMany: jest.fn().mockResolvedValue([]),
        },
        studentAssignment: {
          findFirst: jest.fn(async ({ where }: any) => {
            if (where.id === 'task-approved') {
              return { id: 'task-approved', title: 'Done', status: AssignmentStatus.APPROVED };
            }
            return {
              id: 'task-1',
              title: 'Draft 1',
              status: AssignmentStatus.ASSIGNED,
              deadlineRecord: null,
            };
          }),
          update: jest.fn(async (arg: any) => {
            taskUpdates.push(arg);
            return arg.data;
          }),
          updateMany: jest.fn(async (arg: any) => {
            orderUpdates.push(arg);
            return { count: 1 };
          }),
          count: jest.fn().mockResolvedValue(2),
        },
        studentProfile: {
          update: jest.fn().mockResolvedValue({}),
        },
        goal: {
          findMany: jest.fn().mockResolvedValue([]),
          update: jest.fn().mockResolvedValue({}),
        },
      };

      const goalsService = new GoalsService(
        {
          goal: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'goal-1',
              studentId: 'stu-1',
              curatorId: 'cur-1',
              status: 'IN_PROGRESS',
              archivedAt: null,
              milestones: [],
            }),
          },
          $transaction: jest.fn(async (cb: any) => cb(txMock)),
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch: jest.fn() } as any,
      );

      // Editing approved task content -> ConflictException
      await expect(
        goalsService.updateMilestone(curatorActor, 'goal-1', 'ms-1', {
          assignmentEdits: [{ id: 'task-approved', title: 'Illegal Edit' }],
        }),
      ).rejects.toThrow(ConflictException);

      // Editing existing non-approved task + reordering works
      await goalsService.updateMilestone(curatorActor, 'goal-1', 'ms-1', {
        title: 'Updated MS',
        assignmentEdits: [{ id: 'task-1', title: 'Revised Task Title' }],
        orderedAssignmentIds: ['task-approved', 'task-1'],
      });
      expect(taskUpdates[0]).toMatchObject({
        where: { id: 'task-1' },
        data: expect.objectContaining({ title: 'Revised Task Title' }),
      });
      expect(orderUpdates).toEqual([
        expect.objectContaining({ where: expect.objectContaining({ id: 'task-approved' }), data: { sortOrder: 0 } }),
        expect.objectContaining({ where: expect.objectContaining({ id: 'task-1' }), data: { sortOrder: 1 } }),
      ]);
    });

    it('calculates goal progress proportionally from associated approved tasks inside milestones', () => {
      const progress = calculateGoalProgressFromMilestones(
        [
          {
            id: 'ms-1',
            status: 'IN_PROGRESS',
            assignments: [
              { id: 't1', status: AssignmentStatus.APPROVED },
              { id: 't2', status: AssignmentStatus.REQUIRES_CHECK },
            ],
          },
          {
            id: 'ms-2',
            status: 'APPROVED',
            assignments: [],
          },
        ],
        'IN_PROGRESS',
      );
      // ms-1 is 1/2 (0.5), ms-2 is approved (1.0) => (1.5 / 2) = 75%
      expect(progress).toBe(75);
    });
  });

  describe('Feature 9 — Group Subgroups with Colors & Deduplicated Distribution', () => {
    it('creates colored subgroups under main groups, validates color palette, and prevents 3-level nesting', async () => {
      const prisma: any = {
        studentGroup: {
          findFirst: jest.fn(async ({ where }: any) => {
            if (where.id === 'main-1') {
              return { id: 'main-1', category: 'Honors', parentGroupId: null };
            }
            if (where.id === 'sub-1') {
              return { id: 'sub-1', category: 'Honors', parentGroupId: 'main-1' };
            }
            return null;
          }),
          create: jest.fn(async ({ data }: any) => ({ id: 'sub-new', ...data })),
        },
        activityLog: { create: jest.fn().mockResolvedValue({}) },
        $transaction: jest.fn(async (cb: any) => cb(prisma)),
      };
      const ownership: any = {
        assertHasActivePrimaryStudents: jest.fn().mockResolvedValue(undefined),
      };
      const groupsService = new StudentGroupsService(prisma, ownership);

      await expect(
        groupsService.createGroup(adminActor, {
          name: 'Bad Color',
          color: '#123456' as any,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        groupsService.createGroup(adminActor, {
          name: 'Too Deep',
          parentGroupId: 'sub-1',
          color: 'PURPLE',
        }),
      ).rejects.toThrow(BadRequestException);

      const created = await groupsService.createGroup(adminActor, {
        name: 'STEM Pioneers',
        parentGroupId: 'main-1',
        color: 'PURPLE',
      });
      expect(created.parentGroupId).toBe('main-1');
      expect(created.color).toBe('PURPLE');
    });

    it('distributes assignments to subgroup members without duplicates even with overlapping ids', async () => {
      const createdAssignments: any[] = [];
      const prisma: any = {
        studentGroupMembership: {
          findMany: jest.fn().mockResolvedValue([
            { studentId: 'stu-1' },
            { studentId: 'stu-1' },
            { studentId: 'stu-2' },
          ]),
        },
        studentProfile: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'stu-1',
              userId: 'u-1',
              user: { fullName: 'S1', email: 's1@wise.edu' },
              curatorAssignments: [{ curatorId: 'cur-1' }],
            },
            {
              id: 'stu-2',
              userId: 'u-2',
              user: { fullName: 'S2', email: 's2@wise.edu' },
              curatorAssignments: [{ curatorId: 'cur-1' }],
            },
          ]),
        },
        studentAssignment: {
          findMany: jest.fn(async ({ where }: any) => {
            if (where?.id?.in) return createdAssignments;
            return [];
          }),
          create: jest.fn(async ({ data }: any) => {
            const row = { id: `sa-${createdAssignments.length + 1}`, ...data };
            createdAssignments.push(row);
            return row;
          }),
        },
        assignmentDistributionBatch: {
          create: jest.fn().mockResolvedValue({ id: 'batch-1' }),
          findUniqueOrThrow: jest.fn(async () => ({
            id: 'batch-1',
            assignments: createdAssignments,
          })),
        },
        deadline: { create: jest.fn().mockResolvedValue({}) },
        activityLog: {
          create: jest.fn().mockResolvedValue({}),
          createMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
        notification: {
          create: jest.fn().mockResolvedValue({}),
          createMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
        studentProfileUpdate: jest.fn(),
        $transaction: jest.fn(async (cb: any) => cb({
          ...prisma,
          studentProfile: {
            updateMany: jest.fn().mockResolvedValue({ count: 2 }),
          },
        })),
      };
      const ownership: any = {
        getAssignedStudentIds: jest.fn().mockResolvedValue(['stu-1', 'stu-2']),
      };
      const assignmentsService = new AssignmentsService(
        prisma,
        ownership,
        { dispatch: jest.fn().mockResolvedValue({}) } as any,
      );

      const res = await assignmentsService.distributeAssignment(adminActor, {
        mode: 'GROUPS',
        subgroupId: 'sub-1',
        studentIds: ['stu-1'],
        title: 'Subgroup Essay Prompt',
        defaultDeadlineAt: '2027-01-15T12:00:00.000Z',
      });

      // Exactly 2 unique students receive 1 assignment each (stu-1 is deduplicated)
      expect(res.assignedCount).toBe(2);
      expect(createdAssignments).toHaveLength(2);
    });
  });

  describe('Feature 11 — First Submission REQUIRES_CHECK & Duplicate Approval Lock', () => {
    it('sets status REQUIRES_CHECK on first submission with deduplicated curator notification and SUBMITTED on resubmission', async () => {
      let attemptCount = 0;
      let currentStatus: AssignmentStatus = AssignmentStatus.ASSIGNED;
      const dispatches: any[] = [];

      const prisma: any = {
        studentAssignment: {
          findUnique: jest.fn(async () => ({
            id: 'assign-1',
            studentId: 'stu-1',
            curatorId: 'cur-1',
            title: 'UC Essay',
            status: currentStatus,
            archivedAt: null,
            allowResubmission: true,
            currentDeadlineAt: new Date(Date.now() + 86400000),
            student: {
              id: 'stu-1',
              curatorAssignments: [
                { curatorId: 'cur-1', curator: { userId: 'cur-u-1' } },
              ],
            },
            submissions: attemptCount > 0 ? [{ attemptNumber: attemptCount }] : [],
          })),
          update: jest.fn(async ({ data }: any) => {
            currentStatus = data.status;
            return { status: data.status };
          }),
        },
        assignmentSubmission: {
          findFirst: jest.fn(async () =>
            attemptCount > 0 ? { attemptNumber: attemptCount } : null,
          ),
          create: jest.fn(async ({ data }: any) => {
            attemptCount = data.attemptNumber;
            return { id: `sub-${attemptCount}`, ...data };
          }),
        },
        systemSetting: {
          findUnique: jest.fn().mockResolvedValue({ notifyOnSubmission: true }),
        },
        activityLog: { create: jest.fn().mockResolvedValue({}) },
        $executeRaw: jest.fn().mockResolvedValue(1),
        $transaction: jest.fn(async (cb: any) => cb(prisma)),
      };

      const submissionsService = new SubmissionsService(
        prisma,
        {} as any,
        {
          dispatch: jest.fn(async (payload: any) => {
            dispatches.push(payload);
            return payload;
          }),
        } as any,
      );

      // First submission -> REQUIRES_CHECK
      const first = await submissionsService.createForAssignment(studentActor, 'assign-1', {
        textContent: 'First draft completed',
      });
      expect(first.assignmentStatus).toBe(AssignmentStatus.REQUIRES_CHECK);
      expect(first.submission.isFirstSubmission).toBe(true);
      expect(dispatches[0]).toMatchObject({
        recipientUserId: 'cur-u-1',
        eventType: NotificationEventType.NEW_FEEDBACK,
        dedupeKey: 'assignment-submission:assign-1:sub-1:cur-u-1',
      });

      // Second submission (after revision) -> SUBMITTED
      currentStatus = AssignmentStatus.REVISION_REQUIRED;
      const second = await submissionsService.createForAssignment(studentActor, 'assign-1', {
        textContent: 'Revised second draft',
      });
      expect(second.assignmentStatus).toBe(AssignmentStatus.SUBMITTED);
      expect(second.submission.isFirstSubmission).toBe(false);
    });

    it('prevents repeated approval of an already APPROVED assignment via 409 Conflict', async () => {
      const prisma: any = {
        studentAssignment: {
          findUniqueOrThrow: jest.fn().mockResolvedValue({
            id: 'assign-1',
            status: AssignmentStatus.APPROVED,
            student: { userId: 'stu-u-1' },
            submissions: [],
          }),
        },
      };
      const assignmentsService = new AssignmentsService(
        prisma,
        {
          assertCanAccessAssignment: jest.fn().mockResolvedValue({ id: 'assign-1' }),
        } as any,
        { dispatch: jest.fn() } as any,
      );

      await expect(
        assignmentsService.createReview(curatorActor, 'assign-1', {
          decision: ReviewDecision.APPROVED,
          feedback: 'Double approve attempt',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('Feature 15 — Task Bank Category, Subcategory & Type Filtering', () => {
    it('filters assignment templates in backend query by category, subcategory, assignmentType, and search', async () => {
      const findMany = jest.fn().mockResolvedValue([]);
      const count = jest.fn().mockResolvedValue(0);
      const templatesService = new AssignmentTemplatesService({
        assignmentTemplate: { findMany, count },
      } as any);

      await templatesService.findTemplates(curatorActor, {
        categoryId: 'cat-1',
        subcategory: 'Personal Statement',
        assignmentType: 'CORE',
        priority: PriorityLevel.HIGH,
        search: 'Common App',
        page: 2,
        limit: 10,
        sortBy: 'title',
        sortOrder: 'asc',
        includeArchived: false,
      });

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            categoryId: 'cat-1',
            subcategory: { equals: 'Personal Statement', mode: 'insensitive' },
            assignmentType: 'CORE',
            priority: PriorityLevel.HIGH,
            AND: expect.arrayContaining([
              expect.objectContaining({
                OR: expect.arrayContaining([
                  { visibility: ResourceVisibility.PUBLISHED },
                  { createdById: 'cur-u-1' },
                ]),
              }),
            ]),
          }),
          skip: 10,
          take: 10,
          orderBy: [{ title: 'asc' }, { id: 'asc' }],
        }),
      );
    });
  });
});
