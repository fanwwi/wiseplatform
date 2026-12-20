import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { CuratorAssignmentRole, StudentStatus, UserRole } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { OwnershipService } from '../../common/services/ownership.service';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { StudentsService } from './students.service';

describe('Student Roadmap Integration — Validation, Permissions & Persistence', () => {
  describe('DTO URL Validation (UpdateStudentDto & CreateStudentDto)', () => {
    it('accepts safe http:// and https:// URLs and trims surrounding whitespace', async () => {
      const dtoHttps = plainToInstance(UpdateStudentDto, {
        roadmapUrl: '  https://notion.so/wise-student-roadmap?id=42  ',
      });
      const errorsHttps = await validate(dtoHttps);
      expect(errorsHttps).toHaveLength(0);
      expect(dtoHttps.roadmapUrl).toBe('https://notion.so/wise-student-roadmap?id=42');

      const dtoHttp = plainToInstance(UpdateStudentDto, {
        roadmapUrl: 'http://roadmap.wise.edu/students/123',
      });
      const errorsHttp = await validate(dtoHttp);
      expect(errorsHttp).toHaveLength(0);
      expect(dtoHttp.roadmapUrl).toBe('http://roadmap.wise.edu/students/123');
    });

    it('accepts null and converts empty/whitespace strings to null to remove a Roadmap link', async () => {
      const dtoNull = plainToInstance(UpdateStudentDto, { roadmapUrl: null });
      expect(await validate(dtoNull)).toHaveLength(0);
      expect(dtoNull.roadmapUrl).toBeNull();

      const dtoEmpty = plainToInstance(UpdateStudentDto, { roadmapUrl: '   ' });
      expect(await validate(dtoEmpty)).toHaveLength(0);
      expect(dtoEmpty.roadmapUrl).toBeNull();

      const dtoOmitted = plainToInstance(UpdateStudentDto, { major: 'Economics' });
      expect(await validate(dtoOmitted)).toHaveLength(0);
      expect(dtoOmitted.roadmapUrl).toBeUndefined();
    });

    it.each([
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'ftp://files.example.com/roadmap.pdf',
      'file:///etc/passwd',
      'not-a-valid-url',
      'https://user:secret@example.com/roadmap',
      `https://example.com/${'a'.repeat(2005)}`,
    ])('rejects unsafe or invalid URL: %s', async (badUrl) => {
      const updateDto = plainToInstance(UpdateStudentDto, { roadmapUrl: badUrl });
      const updateErrors = await validate(updateDto);
      expect(updateErrors.length).toBeGreaterThan(0);

      const createDto = plainToInstance(CreateStudentDto, {
        email: 'student@wise.edu',
        fullName: 'Test Student',
        roadmapUrl: badUrl,
      });
      const createErrors = await validate(createDto);
      expect(createErrors.length).toBeGreaterThan(0);
    });
  });

  describe('Service RBAC & Ownership Enforcement', () => {
    function makeHarness() {
      const studentRecord: any = {
        id: 'stu-1',
        userId: 'user-stu-1',
        country: 'Kyrgyzstan',
        city: 'Bishkek',
        major: 'Computer Science',
        roadmapUrl: null,
        colorTag: null,
        parentPhone: '+996700111222',
        attentionReason: null,
        citizenships: ['Kyrgyzstan'],
        archivedAt: null,
        status: StudentStatus.ACTIVE,
        goals: [],
        universityApplications: [],
        documents: [],
        groupMemberships: [],
        curatorAssignments: [
          {
            isActive: true,
            assignmentRole: CuratorAssignmentRole.PRIMARY,
            curatorId: 'cur-primary',
            studentId: 'stu-1',
            curator: {
              userId: 'user-cur-primary',
              user: { id: 'user-cur-primary', fullName: 'Primary Curator' },
            },
          },
          {
            isActive: true,
            assignmentRole: CuratorAssignmentRole.SECONDARY,
            curatorId: 'cur-secondary',
            studentId: 'stu-1',
            curator: {
              userId: 'user-cur-secondary',
              user: { id: 'user-cur-secondary', fullName: 'Secondary Curator' },
            },
          },
        ],
        user: { id: 'user-stu-1', fullName: 'Amina Test', email: 'amina@wise.edu' },
      };

      const prisma: any = {
        studentProfile: {
          findUnique: jest.fn(async ({ where }: any) =>
            where.id === 'stu-1' ? studentRecord : null,
          ),
          update: jest.fn(async ({ data }: any) => {
            Object.assign(studentRecord, data);
            return { ...studentRecord };
          }),
          count: jest.fn(async () => 1),
          findMany: jest.fn(async () => [{ ...studentRecord }]),
        },
        curatorStudentAssignment: {
          findFirst: jest.fn(async ({ where }: any) => {
            if (where.studentId !== 'stu-1' || where.isActive !== true) {
              return null;
            }
            if (where.curatorId === 'cur-primary') {
              return { assignmentRole: CuratorAssignmentRole.PRIMARY };
            }
            if (where.curatorId === 'cur-secondary') {
              return { assignmentRole: CuratorAssignmentRole.SECONDARY };
            }
            return null;
          }),
        },
        user: { update: jest.fn(async () => studentRecord.user) },
        activityLog: { create: jest.fn(async () => ({})) },
        $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
      };

      const ownershipService = new OwnershipService(prisma);
      const notificationsService: any = { dispatch: jest.fn() };
      const service = new StudentsService(
        prisma,
        ownershipService,
        notificationsService,
      );

      return { service, prisma, studentRecord };
    }

    const adminActor: any = {
      id: 'user-admin',
      role: UserRole.ADMIN,
      fullName: 'Admin User',
    };
    const primaryCurator: any = {
      id: 'user-cur-primary',
      role: UserRole.CURATOR,
      curatorProfileId: 'cur-primary',
      fullName: 'Primary Curator',
    };
    const secondaryCurator: any = {
      id: 'user-cur-secondary',
      role: UserRole.CURATOR,
      curatorProfileId: 'cur-secondary',
      fullName: 'Secondary Curator',
    };
    const unassignedCurator: any = {
      id: 'user-cur-other',
      role: UserRole.CURATOR,
      curatorProfileId: 'cur-other',
      fullName: 'Other Curator',
    };
    const studentSelf: any = {
      id: 'user-stu-1',
      role: UserRole.STUDENT,
      studentProfileId: 'stu-1',
      fullName: 'Amina Test',
    };

    it('allows ADMIN to add, replace, and remove a student Roadmap URL while preserving other fields', async () => {
      const { service, studentRecord } = makeHarness();

      const added = await service.updateStudent(adminActor, 'stu-1', {
        roadmapUrl: 'https://docs.google.com/document/d/roadmap-v1',
      });
      expect(added.roadmapUrl).toBe('https://docs.google.com/document/d/roadmap-v1');
      expect(studentRecord.major).toBe('Computer Science');

      const replaced = await service.updateStudent(adminActor, 'stu-1', {
        roadmapUrl: 'https://notion.so/wise/roadmap-v2',
      });
      expect(replaced.roadmapUrl).toBe('https://notion.so/wise/roadmap-v2');

      // Updating unrelated field does NOT wipe roadmapUrl
      const otherUpdate = await service.updateStudent(adminActor, 'stu-1', {
        major: 'Data Science',
      });
      expect(otherUpdate.roadmapUrl).toBe('https://notion.so/wise/roadmap-v2');
      expect(otherUpdate.major).toBe('Data Science');

      const removed = await service.updateStudent(adminActor, 'stu-1', {
        roadmapUrl: null,
      });
      expect(removed.roadmapUrl).toBeNull();
    });

    it('allows PRIMARY CURATOR to manage Roadmap for assigned student, but blocks unassigned & SECONDARY curators', async () => {
      const { service } = makeHarness();

      const added = await service.updateStudent(primaryCurator, 'stu-1', {
        roadmapUrl: 'https://miro.com/app/board/student-roadmap',
      });
      expect(added.roadmapUrl).toBe('https://miro.com/app/board/student-roadmap');

      await expect(
        service.updateStudent(unassignedCurator, 'stu-1', {
          roadmapUrl: 'https://example.com/hijack',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateStudent(secondaryCurator, 'stu-1', {
          roadmapUrl: 'https://example.com/secondary-edit',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Secondary curator can still read the student's roadmap
      const secondaryView = await service.findOneById(secondaryCurator, 'stu-1');
      expect(secondaryView.roadmapUrl).toBe('https://miro.com/app/board/student-roadmap');

      // Primary curator can remove the link
      const removed = await service.updateStudent(primaryCurator, 'stu-1', {
        roadmapUrl: null,
      });
      expect(removed.roadmapUrl).toBeNull();
    });

    it('lets STUDENT view their own Roadmap read-only and strictly forbids adding, editing, or removing it', async () => {
      const { service, studentRecord } = makeHarness();
      studentRecord.roadmapUrl = 'https://notion.so/wise/student-plan';

      const ownProfile = await service.findOneById(studentSelf, 'stu-1');
      expect(ownProfile.roadmapUrl).toBe('https://notion.so/wise/student-plan');

      await expect(
        service.updateStudent(studentSelf, 'stu-1', {
          roadmapUrl: 'https://evil.example.com',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateStudent(studentSelf, 'stu-1', {
          roadmapUrl: null,
        }),
      ).rejects.toThrow(ForbiddenException);

      // Student can still update permitted personal fields without affecting roadmapUrl
      const updatedCity = await service.updateStudent(studentSelf, 'stu-1', {
        city: 'Almaty',
      });
      expect(updatedCity.city).toBe('Almaty');
      expect(updatedCity.roadmapUrl).toBe('https://notion.so/wise/student-plan');
    });

    it('rejects unsafe URLs at the service layer as defense-in-depth', async () => {
      const { service } = makeHarness();
      await expect(
        service.updateStudent(adminActor, 'stu-1', {
          roadmapUrl: 'javascript:alert(1)',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
