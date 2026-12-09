import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AssignmentStatus, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AssignmentsService } from './assignments/assignments.service';
import { DocumentsService } from './documents/documents.service';
import { MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES } from './documents/dto/documents.dto';
import { RequestsService } from './requests/requests.service';
import { SubmissionsService } from './submissions/submissions.service';

const adminActor: AuthenticatedUser = {
  id: 'adm-u-1',
  email: 'admin@wise.test',
  role: UserRole.ADMIN,
  fullName: 'Admin User',
  curatorProfileId: null,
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

const curatorActor: AuthenticatedUser = {
  id: 'cur-u-1',
  email: 'curator@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Primary Curator',
  curatorProfileId: 'cur-p-1',
  studentProfileId: null,
  timezone: 'UTC',
};

describe('Ecosystem Workflow Rules (5MB Upload Limit, Checklist Toggle, Link-Only Requests & Categories)', () => {
  describe('DocumentsService & SubmissionsService — Strict 5 MB Limit & Requests Block', () => {
    it('rejects presignUpload for submissions when fileSizeBytes > 5 MB', async () => {
      const storageMock = {
        isConfigured: () => true,
        getProviderName: () => 'minio',
        getPresignedUploadUrl: jest.fn(),
      };
      const ownershipMock = {
        assertCanWriteStudent: jest.fn().mockResolvedValue(undefined),
      };
      const service = new DocumentsService(
        {} as any,
        ownershipMock as any,
        storageMock as any,
      );

      await expect(
        service.presignUpload(studentActor, {
          studentId: 'stu-p-1',
          fileName: 'huge-essay.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES + 1,
          folder: 'submissions',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(storageMock.getPresignedUploadUrl).not.toHaveBeenCalled();
    });

    it('rejects binary upload to folder "requests" and > 5 MB submission uploads', async () => {
      const ownershipMock = {
        assertCanWriteStudent: jest.fn().mockResolvedValue(undefined),
      };
      const service = new DocumentsService(
        {} as any,
        ownershipMock as any,
        { isConfigured: () => false } as any,
      );

      await expect(
        service.uploadBinaryDocument(
          studentActor,
          {
            originalname: 'doc.pdf',
            mimetype: 'application/pdf',
            size: 100,
            buffer: Buffer.from('%PDF-1.4\n'),
          },
          { studentId: 'stu-p-1', folder: 'requests' },
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.uploadBinaryDocument(
          studentActor,
          {
            originalname: 'huge.pdf',
            mimetype: 'application/pdf',
            size: MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES + 10,
            buffer: Buffer.from('%PDF-1.4\n'),
          },
          { studentId: 'stu-p-1', folder: 'submissions' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects assignment submission referencing an existing Document > 5 MB', async () => {
      const ownershipMock = {
        assertCanAccessAssignment: jest.fn().mockResolvedValue({
          id: 'assign-1',
          studentId: 'stu-p-1',
        }),
      };
      const prismaMock = {
        studentAssignment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'assign-1',
            studentId: 'stu-p-1',
            curatorId: 'cur-p-1',
            title: 'Essay Draft',
            status: AssignmentStatus.IN_PROGRESS,
            allowResubmission: true,
            archivedAt: null,
            submissions: [],
            currentDeadlineAt: new Date(Date.now() + 86400000),
            student: {
              id: 'stu-p-1',
              userId: 'stu-u-1',
              user: { fullName: 'Student One' },
              curatorAssignments: [],
            },
          }),
        },
        document: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'doc-big',
              title: 'Huge.pdf',
              originalFileName: 'Huge.pdf',
              mimeType: 'application/pdf',
              fileSizeBytes: BigInt(MAX_ASSIGNMENT_SUBMISSION_FILE_SIZE_BYTES + 1024),
              storageKey: 'students/stu-p-1/huge.pdf',
            },
          ]),
        },
      };

      const service = new SubmissionsService(
        prismaMock as any,
        ownershipMock as any,
        { dispatch: jest.fn() } as any,
        { isConfigured: () => false } as any,
      );

      await expect(
        service.createForAssignment(studentActor, 'assign-1', {
          documentIds: ['doc-big'],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('AssignmentsService — Interactive Checklist Toggle', () => {
    it('toggles checklist item in DB without approving assignment and blocks approved assignments', async () => {
      const updateFn = jest.fn().mockResolvedValue({
        id: 'chk-1',
        assignmentId: 'assign-1',
        title: 'Proofread',
        isCompleted: true,
      });

      const assignmentUpdateFn = jest.fn().mockResolvedValue({});

      const prismaMock = {
        studentAssignment: {
          findUniqueOrThrow: jest
            .fn()
            .mockResolvedValueOnce({
              id: 'assign-1',
              status: AssignmentStatus.ASSIGNED,
              studentId: 'stu-p-1',
              curatorId: 'cur-p-1',
            })
            .mockResolvedValueOnce({
              id: 'assign-1',
              status: AssignmentStatus.APPROVED,
              studentId: 'stu-p-1',
              curatorId: 'cur-p-1',
            }),
        },
        assignmentChecklistItem: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'chk-1',
            assignmentId: 'assign-1',
            title: 'Proofread',
            isCompleted: false,
          }),
        },
        $transaction: jest.fn(async (cb: any) =>
          cb({
            assignmentChecklistItem: { update: updateFn },
            studentAssignment: {
              update: assignmentUpdateFn,
              findUniqueOrThrow: jest.fn().mockResolvedValue({
                id: 'assign-1',
                status: AssignmentStatus.IN_PROGRESS,
                checklistItems: [
                  { id: 'chk-1', title: 'Proofread', isCompleted: true },
                ],
              }),
            },
            activityLog: { create: jest.fn().mockResolvedValue({}) },
          }),
        ),
      };

      const service = new AssignmentsService(
        prismaMock as any,
        { assertCanAccessAssignment: jest.fn().mockResolvedValue({ id: 'assign-1' }) } as any,
        { dispatch: jest.fn() } as any,
      );

      const updated = await service.toggleChecklistItem(
        studentActor,
        'assign-1',
        'chk-1',
        true,
      );
      expect(updated.status).toBe(AssignmentStatus.IN_PROGRESS);
      expect(updated.checklistItems[0].isCompleted).toBe(true);
      expect(updateFn).toHaveBeenCalledTimes(1);
      expect(assignmentUpdateFn).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: AssignmentStatus.IN_PROGRESS },
        }),
      );

      await expect(
        service.toggleChecklistItem(studentActor, 'assign-1', 'chk-1', false),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('RequestsService — Link-Only Enforcement & Category Governance', () => {
    it('forbids non-ADMIN from creating or deleting request categories', async () => {
      const service = new RequestsService(
        {} as any,
        {} as any,
        {} as any,
      );

      await expect(
        service.createCategory(curatorActor, {
          nameEn: 'Scholarships',
          nameRu: 'Стипендии',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(service.deleteCategory(studentActor, 'cat-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('blocks deleting a request category referenced by requests (ConflictException)', async () => {
      const prismaMock = {
        studentRequestCategory: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ id: 'cat-1', nameEn: 'Documents' }),
        },
        studentRequest: {
          count: jest.fn().mockResolvedValue(3),
        },
      };
      const service = new RequestsService(
        prismaMock as any,
        {} as any,
        {} as any,
      );

      await expect(service.deleteCategory(adminActor, 'cat-1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('rejects direct file attachments (documentIds) and non-http(s) URLs in Student Requests', async () => {
      const service = new RequestsService(
        {
          studentRequestCategory: {
            findFirst: jest.fn().mockResolvedValue({ id: 'cat-1', nameEn: 'Documents' }),
          },
        } as any,
        { assertCanWriteStudent: jest.fn().mockResolvedValue(undefined) } as any,
        { dispatch: jest.fn() } as any,
      );

      await expect(
        service.create(studentActor, {
          title: 'Review my transcript',
          categoryId: 'cat-1',
          documentIds: ['doc-1'],
        } as any),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(studentActor, {
          title: 'Bad URL',
          categoryId: 'cat-1',
          links: [{ title: 'XSS', url: 'javascript:alert(1)' }],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
