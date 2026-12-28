import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AvailabilityHostRole,
  AvailabilitySlotStatus,
  CuratorStatus,
  DocumentSourceType,
  DocumentType,
  MeetingStatus,
  MentorStatus,
  NotificationEventType,
  PriorityLevel,
  UserRole,
  VerificationStatus,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { DocumentsService } from './documents/documents.service';
import { LearningService } from './learning/learning.service';
import { VideoProviderRegistry } from './learning/video-providers/video-provider.registry';
import { AvailabilityService } from './meetings/availability.service';
import { MeetingsService } from './meetings/meetings.service';

const adminActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@wise.test',
  role: UserRole.ADMIN,
  fullName: 'Admin User',
  timezone: 'UTC',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: null,
};

const curatorActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'curator@wise.test',
  role: UserRole.CURATOR,
  fullName: 'Curator One',
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: '10000000-0000-4000-8000-000000000002',
  curatorStatus: CuratorStatus.ACTIVE,
  mentorProfileId: null,
};

const mentorActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'mentor@wise.test',
  role: UserRole.MENTOR,
  fullName: 'Mentor One',
  timezone: 'Asia/Bishkek',
  studentProfileId: null,
  curatorProfileId: null,
  mentorProfileId: '10000000-0000-4000-8000-000000000003',
  mentorStatus: MentorStatus.ACTIVE,
};

const studentActor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000004',
  email: 'student@wise.test',
  role: UserRole.STUDENT,
  fullName: 'Student One',
  timezone: 'Asia/Bishkek',
  studentProfileId: '20000000-0000-4000-8000-000000000004',
  curatorProfileId: null,
  mentorProfileId: null,
};

const otherStudentActor: AuthenticatedUser = {
  ...studentActor,
  id: '00000000-0000-4000-8000-000000000005',
  email: 'other-student@wise.test',
  studentProfileId: '20000000-0000-4000-8000-000000000005',
};

describe('WISE Platform 2026 Improvements — Comprehensive Service & Security Tests', () => {
  // =========================================================================
  // 1. YOUTUBE DEFAULT CAPTIONS SUPPRESSION & ROLE PLAYBACK PARITY
  // =========================================================================
  describe('1. YouTube Default Captions Suppression & Role Playback Parity', () => {
    it('configures cc_load_policy=0 without cc_lang_pref or custom subtitle payload for Admin, Curator, Mentor, and Student playback', async () => {
      const lessonId = '30000000-0000-4000-8000-000000000001';
      const videoId1 = '30000000-0000-4000-8000-000000000002';
      const videoId2 = '30000000-0000-4000-8000-000000000003';
      const videoId3 = '30000000-0000-4000-8000-000000000004';
      const lessonRecord = {
        id: lessonId,
        title: 'YouTube Multi-Part Lesson',
        archivedAt: null,
        isActive: true,
        accessMode: 'INHERIT_MODULE',
        externalVideoUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
        videos: [
          {
            id: videoId1,
            lessonId,
            title: 'Manual captions video',
            externalVideoUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
            sortOrder: 0,
          },
          {
            id: videoId2,
            lessonId,
            title: 'Auto-generated captions video',
            externalVideoUrl: 'https://youtu.be/dQw4w9WgXcQ',
            sortOrder: 1,
          },
          {
            id: videoId3,
            lessonId,
            title: 'No captions video',
            externalVideoUrl: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
            sortOrder: 2,
          },
        ],
        groupAccess: [],
        studentAccess: [],
        staffAccess: [{ userId: curatorActor.id }, { userId: mentorActor.id }],
        stage: {
          id: 'stage-1',
          archivedAt: null,
          staffAccess: [],
          module: {
            id: 'mod-1',
            archivedAt: null,
            isActive: true,
            accessMode: 'ALL_STUDENTS',
            groupAccess: [],
            studentAccess: [],
            staffAccess: [{ userId: curatorActor.id }, { userId: mentorActor.id }],
          },
        },
      };

      const prismaMock: any = {
        videoLesson: {
          findUnique: jest.fn(async () => lessonRecord),
        },
        learningModule: {
          findMany: jest.fn(async () => [
            {
              ...lessonRecord.stage.module,
              stages: [{ ...lessonRecord.stage, lessons: [lessonRecord] }],
            },
          ]),
        },
        curatorProfile: {
          findUnique: jest.fn(async () => ({
            id: curatorActor.curatorProfileId,
            status: CuratorStatus.ACTIVE,
            archivedAt: null,
          })),
        },
        mentorProfile: {
          findUnique: jest.fn(async () => ({
            id: mentorActor.mentorProfileId,
            status: MentorStatus.ACTIVE,
            archivedAt: null,
          })),
        },
        studentProfile: {
          findUnique: jest.fn(async () => ({
            id: studentActor.studentProfileId,
            status: 'ACTIVE',
            archivedAt: null,
          })),
        },
        studentGroupMembership: {
          findMany: jest.fn(async () => []),
        },
        videoLessonProgress: {
          findMany: jest.fn(async () => []),
        },
        lessonVideoProgress: {
          findMany: jest.fn(async () => []),
        },
        quizAttempt: {
          findMany: jest.fn(async () => []),
        },
      };

      const service = new LearningService(
        prismaMock,
        {} as any,
        new VideoProviderRegistry({ get: () => undefined } as any),
        undefined,
      );

      for (const actor of [adminActor, curatorActor, mentorActor, studentActor]) {
        const playback = await service.requestVideoPlayback(actor, lessonId, {
          videoId: videoId1,
        });
        expect(playback.provider).toBe('youtube');
        const embed = new URL(playback.embedUrl!);
        expect(embed.origin).toBe('https://www.youtube-nocookie.com');
        expect(embed.searchParams.get('cc_load_policy')).toBe('0');
        expect(embed.searchParams.get('cc_lang_pref')).toBeNull();
        expect(embed.searchParams.get('enablejsapi')).toBe('1');
        expect('subtitles' in playback).toBe(false);
      }

      // Also verify all 3 YouTube URL styles (manual captions / auto-captions / no captions)
      for (const vid of [videoId1, videoId2, videoId3]) {
        const playback = await service.requestVideoPlayback(adminActor, lessonId, {
          videoId: vid,
        });
        const embed = new URL(playback.embedUrl!);
        expect(embed.searchParams.get('cc_load_policy')).toBe('0');
        expect(embed.searchParams.get('cc_lang_pref')).toBeNull();
      }
    });
  });

  // =========================================================================
  // 2. MULTI-MODULE STAFF ACCESS & DASHBOARD SUMMARY
  // =========================================================================
  describe('2. Multiple Module Staff Access Selection & Revocation', () => {
    it('lets Admin assign multiple modules to Curator and Mentor, avoids duplicates, and enforces revocation immediately', async () => {
      const modA = '40000000-0000-4000-8000-000000000001';
      const modB = '40000000-0000-4000-8000-000000000002';
      const modC = '40000000-0000-4000-8000-000000000003';

      const moduleStaffGrants: Array<{ moduleId: string; userId: string }> = [];
      const stageStaffGrants: Array<{ stageId: string; userId: string; moduleId: string }> = [];

      const modulesList = [
        { id: modA, title: 'Frontend Development', description: 'UI', isActive: true, archivedAt: null, stages: [{ id: 'st-a', moduleId: modA, title: 'S1', archivedAt: null, staffAccess: [], lessons: [{ id: 'les-a', stageId: 'st-a', title: 'L1', isActive: true, archivedAt: null, staffAccess: [], videos: [], groupAccess: [], studentAccess: [] }] }], groupAccess: [], studentAccess: [] },
        { id: modB, title: 'AI & Machine Learning', description: 'ML', isActive: true, archivedAt: null, stages: [], groupAccess: [], studentAccess: [] },
        { id: modC, title: 'DevOps', description: 'Ops', isActive: true, archivedAt: null, stages: [], groupAccess: [], studentAccess: [] },
      ];

      const hydrateTree = () =>
        modulesList.map((m) => ({
          ...m,
          staffAccess: moduleStaffGrants
            .filter((g) => g.moduleId === m.id)
            .map((g) => ({ userId: g.userId, user: { id: g.userId } })),
        }));

      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        user: {
          findUnique: jest.fn(async ({ where }: any) => {
            if (where.id === curatorActor.id) return { id: curatorActor.id, fullName: curatorActor.fullName, email: curatorActor.email, role: UserRole.CURATOR, archivedAt: null };
            if (where.id === mentorActor.id) return { id: mentorActor.id, fullName: mentorActor.fullName, email: mentorActor.email, role: UserRole.MENTOR, archivedAt: null };
            return null;
          }),
        },
        curatorProfile: {
          findUnique: jest.fn(async () => ({ id: curatorActor.curatorProfileId, status: CuratorStatus.ACTIVE, archivedAt: null })),
        },
        mentorProfile: {
          findUnique: jest.fn(async () => ({ id: mentorActor.mentorProfileId, status: MentorStatus.ACTIVE, archivedAt: null })),
        },
        learningModule: {
          findMany: jest.fn(async ({ where }: any) => {
            const hydrated = hydrateTree();
            if (where?.id?.in) {
              return hydrated.filter((m) => where.id.in.includes(m.id));
            }
            return hydrated;
          }),
        },
        learningModuleStaffAccess: {
          findMany: jest.fn(async ({ where }: any) =>
            moduleStaffGrants.filter((g) => g.userId === where.userId),
          ),
          deleteMany: jest.fn(async ({ where }: any) => {
            for (let i = moduleStaffGrants.length - 1; i >= 0; i--) {
              if (moduleStaffGrants[i].userId === where.userId) {
                moduleStaffGrants.splice(i, 1);
              }
            }
            return { count: 1 };
          }),
          createMany: jest.fn(async ({ data }: any) => {
            for (const row of data) {
              if (!moduleStaffGrants.some((g) => g.moduleId === row.moduleId && g.userId === row.userId)) {
                moduleStaffGrants.push({ moduleId: row.moduleId, userId: row.userId });
              }
            }
            return { count: data.length };
          }),
        },
        learningStageStaffAccess: {
          deleteMany: jest.fn(async ({ where }: any) => {
            for (let i = stageStaffGrants.length - 1; i >= 0; i--) {
              if (
                stageStaffGrants[i].userId === where.userId &&
                where.stage?.moduleId?.in?.includes(stageStaffGrants[i].moduleId)
              ) {
                stageStaffGrants.splice(i, 1);
              }
            }
            return { count: 0 };
          }),
        },
        videoLessonStaffAccess: { deleteMany: jest.fn(async () => ({ count: 0 })) },
        activityLog: { create: jest.fn(async () => ({})) },
      };

      const accessCacheMock: any = {
        invalidateGlobalAccess: jest.fn(async () => undefined),
        invalidateStudentsAccess: jest.fn(async () => undefined),
      };

      const service = new LearningService(
        prismaMock,
        {} as any,
        new VideoProviderRegistry({ get: () => undefined } as any),
        accessCacheMock,
      );

      // Assign modA + modB (with intentional duplicate modA) to Curator
      const resCurator = await service.setStaffMemberModuleAccess(adminActor, curatorActor.id, {
        moduleIds: [modA, modB, modA],
      });
      expect(resCurator.moduleIds).toEqual([modA, modB]);
      expect(accessCacheMock.invalidateStudentsAccess).toHaveBeenCalledWith([`staff:${curatorActor.id}`]);

      // Assign modB + modC to Mentor
      const resMentor = await service.setStaffMemberModuleAccess(adminActor, mentorActor.id, {
        moduleIds: [modB, modC],
      });
      expect(resMentor.moduleIds).toEqual([modB, modC]);

      // Curator dashboard sees ONLY modA and modB (not modC!)
      const curatorDashboard = await service.getMyStaffLearningAccess(curatorActor);
      expect(curatorDashboard.modules.map((m: any) => m.id)).toEqual([modA, modB]);

      // Mentor dashboard sees ONLY modB and modC (not modA!)
      const mentorDashboard = await service.getMyStaffLearningAccess(mentorActor);
      expect(mentorDashboard.modules.map((m: any) => m.id)).toEqual([modB, modC]);

      // Revoke modA from Curator -> immediately disappears from dashboard
      await service.setStaffMemberModuleAccess(adminActor, curatorActor.id, {
        moduleIds: [modB],
      });
      const curatorAfterRevoke = await service.getMyStaffLearningAccess(curatorActor);
      expect(curatorAfterRevoke.modules.map((m: any) => m.id)).toEqual([modB]);

      // Non-admin cannot change staff module access
      await expect(
        service.setStaffMemberModuleAccess(curatorActor, mentorActor.id, { moduleIds: [modA] }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('synchronizes Admin overview, staff dashboards, and Learning Library across multiple Curators and Mentors (3 grant -> verify -> 1 revoke -> isolation -> partial scope -> grant dates)', async () => {
      const curatorTwoActor: AuthenticatedUser = {
        ...curatorActor,
        id: '00000000-0000-4000-8000-000000000012',
        email: 'curator2@wise.test',
        fullName: 'Curator Two',
        curatorProfileId: '10000000-0000-4000-8000-000000000012',
      };
      const mentorTwoActor: AuthenticatedUser = {
        ...mentorActor,
        id: '00000000-0000-4000-8000-000000000013',
        email: 'mentor2@wise.test',
        fullName: 'Mentor Two',
        mentorProfileId: '10000000-0000-4000-8000-000000000013',
      };

      const modFe = '41000000-0000-4000-8000-000000000001';
      const modBe = '41000000-0000-4000-8000-000000000002';
      const modAi = '41000000-0000-4000-8000-000000000003';
      const modOps = '41000000-0000-4000-8000-000000000004';

      const usersById: Record<string, any> = {
        [curatorActor.id]: { id: curatorActor.id, fullName: curatorActor.fullName, email: curatorActor.email, role: UserRole.CURATOR, isActive: true, archivedAt: null },
        [curatorTwoActor.id]: { id: curatorTwoActor.id, fullName: curatorTwoActor.fullName, email: curatorTwoActor.email, role: UserRole.CURATOR, isActive: true, archivedAt: null },
        [mentorActor.id]: { id: mentorActor.id, fullName: mentorActor.fullName, email: mentorActor.email, role: UserRole.MENTOR, isActive: true, archivedAt: null },
        [mentorTwoActor.id]: { id: mentorTwoActor.id, fullName: mentorTwoActor.fullName, email: mentorTwoActor.email, role: UserRole.MENTOR, isActive: true, archivedAt: null },
      };

      const moduleStaffGrants: Array<{ moduleId: string; userId: string; createdAt: Date }> = [];
      const stageStaffGrants: Array<{ stageId: string; moduleId: string; userId: string; createdAt: Date }> = [
        { stageId: 'st-ops-1', moduleId: modOps, userId: curatorTwoActor.id, createdAt: new Date('2026-12-20T09:00:00.000Z') },
      ];

      const rawModules = [
        {
          id: modFe,
          title: 'Frontend Development',
          description: 'FE',
          isActive: true,
          archivedAt: null,
          accessMode: 'RESTRICTED',
          groupAccess: [],
          studentAccess: [],
          stages: [{ id: 'st-fe-1', moduleId: modFe, title: 'React Basics', archivedAt: null, lessons: [{ id: 'les-fe-1', stageId: 'st-fe-1', title: 'Components', isActive: true, archivedAt: null, staffAccess: [], videos: [], groupAccess: [], studentAccess: [] }] }],
        },
        {
          id: modBe,
          title: 'Backend Development',
          description: 'BE',
          isActive: true,
          archivedAt: null,
          accessMode: 'RESTRICTED',
          groupAccess: [],
          studentAccess: [],
          stages: [{ id: 'st-be-1', moduleId: modBe, title: 'NestJS API', archivedAt: null, lessons: [{ id: 'les-be-1', stageId: 'st-be-1', title: 'Controllers', isActive: true, archivedAt: null, staffAccess: [], videos: [], groupAccess: [], studentAccess: [] }] }],
        },
        {
          id: modAi,
          title: 'AI & Machine Learning',
          description: 'AI',
          isActive: true,
          archivedAt: null,
          accessMode: 'RESTRICTED',
          groupAccess: [],
          studentAccess: [],
          stages: [{ id: 'st-ai-1', moduleId: modAi, title: 'Intro to ML', archivedAt: null, lessons: [{ id: 'les-ai-1', stageId: 'st-ai-1', title: 'Models', isActive: true, archivedAt: null, staffAccess: [], videos: [], groupAccess: [], studentAccess: [] }] }],
        },
        {
          id: modOps,
          title: 'DevOps',
          description: 'Ops',
          isActive: true,
          archivedAt: null,
          accessMode: 'RESTRICTED',
          groupAccess: [],
          studentAccess: [],
          stages: [{ id: 'st-ops-1', moduleId: modOps, title: 'CI/CD', archivedAt: null, lessons: [{ id: 'les-ops-1', stageId: 'st-ops-1', title: 'Pipelines', isActive: true, archivedAt: null, staffAccess: [], videos: [], groupAccess: [], studentAccess: [] }] }],
        },
      ];

      const hydrateTree = () =>
        rawModules.map((m) => ({
          ...m,
          staffAccess: moduleStaffGrants
            .filter((g) => g.moduleId === m.id)
            .map((g) => ({ userId: g.userId, createdAt: g.createdAt, user: usersById[g.userId] })),
          stages: m.stages.map((st) => ({
            ...st,
            staffAccess: stageStaffGrants
              .filter((g) => g.stageId === st.id)
              .map((g) => ({ userId: g.userId, createdAt: g.createdAt, user: usersById[g.userId] })),
          })),
        }));

      let clockTick = 0;
      const nextDate = () => new Date(Date.parse('2026-12-24T08:00:00.000Z') + ++clockTick * 60_000);

      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        user: {
          findUnique: jest.fn(async ({ where }: any) => usersById[where.id] ?? null),
        },
        curatorProfile: {
          findUnique: jest.fn(async ({ where }: any) => ({
            id: where.id,
            status: CuratorStatus.ACTIVE,
            archivedAt: null,
          })),
          findMany: jest.fn(async () => [
            { id: curatorActor.curatorProfileId, userId: curatorActor.id, status: CuratorStatus.ACTIVE, user: usersById[curatorActor.id] },
            { id: curatorTwoActor.curatorProfileId, userId: curatorTwoActor.id, status: CuratorStatus.ACTIVE, user: usersById[curatorTwoActor.id] },
          ]),
        },
        mentorProfile: {
          findUnique: jest.fn(async ({ where }: any) => ({
            id: where.id,
            status: MentorStatus.ACTIVE,
            archivedAt: null,
          })),
          findMany: jest.fn(async () => [
            { id: mentorActor.mentorProfileId, userId: mentorActor.id, status: MentorStatus.ACTIVE, user: usersById[mentorActor.id] },
            { id: mentorTwoActor.mentorProfileId, userId: mentorTwoActor.id, status: MentorStatus.ACTIVE, user: usersById[mentorTwoActor.id] },
          ]),
        },
        learningModule: {
          findMany: jest.fn(async ({ where }: any) => {
            const hydrated = hydrateTree();
            if (where?.id?.in) return hydrated.filter((m) => where.id.in.includes(m.id));
            return hydrated;
          }),
          count: jest.fn(async () => 0),
        },
        learningModuleStaffAccess: {
          findMany: jest.fn(async ({ where }: any) =>
            moduleStaffGrants.filter((g) => g.userId === where.userId),
          ),
          deleteMany: jest.fn(async ({ where }: any) => {
            for (let i = moduleStaffGrants.length - 1; i >= 0; i--) {
              const g = moduleStaffGrants[i];
              const matchUser = !where.userId || g.userId === where.userId;
              const matchMod = !where.moduleId?.in || where.moduleId.in.includes(g.moduleId);
              if (matchUser && matchMod) {
                moduleStaffGrants.splice(i, 1);
              }
            }
            return { count: 1 };
          }),
          createMany: jest.fn(async ({ data }: any) => {
            for (const row of data) {
              if (!moduleStaffGrants.some((g) => g.moduleId === row.moduleId && g.userId === row.userId)) {
                moduleStaffGrants.push({ moduleId: row.moduleId, userId: row.userId, createdAt: nextDate() });
              }
            }
            return { count: data.length };
          }),
        },
        learningStageStaffAccess: {
          deleteMany: jest.fn(async ({ where }: any) => {
            for (let i = stageStaffGrants.length - 1; i >= 0; i--) {
              const g = stageStaffGrants[i];
              const matchUser = !where.userId || g.userId === where.userId;
              const matchNotIn = !where.stage?.moduleId?.notIn || !where.stage.moduleId.notIn.includes(g.moduleId);
              if (matchUser && matchNotIn) {
                stageStaffGrants.splice(i, 1);
              }
            }
            return { count: 0 };
          }),
        },
        videoLessonStaffAccess: { deleteMany: jest.fn(async () => ({ count: 0 })) },
        activityLog: { create: jest.fn(async () => ({})) },
      };

      const ownershipMock: any = {
        getAssignedStudentIds: jest.fn(async () => []),
      };
      const accessCacheMock: any = {
        invalidateGlobalAccess: jest.fn(async () => undefined),
        invalidateStudentsAccess: jest.fn(async () => undefined),
      };

      const service = new LearningService(
        prismaMock,
        ownershipMock,
        new VideoProviderRegistry({ get: () => undefined } as any),
        accessCacheMock,
      );

      // 1. Grant 3 modules to Curator 1, and 1 module (+ existing partial stage on DevOps) to Curator 2
      await service.setStaffMemberModuleAccess(adminActor, curatorActor.id, {
        moduleIds: [modFe, modBe, modAi],
      });
      await service.setStaffMemberModuleAccess(adminActor, curatorTwoActor.id, {
        moduleIds: [modFe],
      });
      // Re-attach Curator 2's partial stage grant on DevOps to verify PARTIAL scope reporting
      stageStaffGrants.push({
        stageId: 'st-ops-1',
        moduleId: modOps,
        userId: curatorTwoActor.id,
        createdAt: new Date('2026-12-20T09:00:00.000Z'),
      });

      // 2. Verify Admin overview sees exact 3 granted modules for Curator 1, with original grant dates
      const adminOverview1 = await service.getStaffLearningAccessOverview(adminActor);
      const cur1Overview = adminOverview1.curators.find((c: any) => c.userId === curatorActor.id)!;
      const cur2Overview = adminOverview1.curators.find((c: any) => c.userId === curatorTwoActor.id)!;
      expect(cur1Overview.accessSummary.totalModules).toBe(4);
      expect(cur1Overview.accessSummary.availableModulesCount).toBe(3);
      expect(
        cur1Overview.accessSummary.modules
          .filter((m: any) => m.accessStatus === 'GRANTED')
          .map((m: any) => m.moduleId),
      ).toEqual([modFe, modBe, modAi]);
      expect(
        cur1Overview.accessSummary.modules.find((m: any) => m.moduleId === modOps)?.accessStatus,
      ).toBe('NO_ACCESS');
      const originalFeGrantedAt = cur1Overview.accessSummary.modules.find(
        (m: any) => m.moduleId === modFe,
      )?.grantedAt;
      expect(originalFeGrantedAt).toBeTruthy();

      // Verify Curator 2's partial stage grant on DevOps is clearly distinguished from full module grant
      const cur2Ops = cur2Overview.accessSummary.modules.find((m: any) => m.moduleId === modOps)!;
      expect(cur2Ops.accessStatus).toBe('PARTIAL');
      expect(cur2Ops.accessScope).toBe('STAGE');
      expect(cur2Ops.inheritedFromModule).toBe(false);
      expect(cur2Ops.grantedStages.map((s: any) => s.title)).toEqual(['CI/CD']);

      // 3. Verify Curator 1 dashboard & Learning Library return those exact 3 modules
      const cur1Dash1 = await service.getMyStaffLearningAccess(curatorActor);
      expect(cur1Dash1.modules.map((m: any) => m.id)).toEqual([modFe, modBe, modAi]);
      const cur1Lib1 = await service.getCurriculum(curatorActor, {});
      expect(cur1Lib1.modules.map((m: any) => m.id)).toEqual([modFe, modBe, modAi]);

      // 4. Revoke 1 module (modAi) from Curator 1
      await service.setStaffMemberModuleAccess(adminActor, curatorActor.id, {
        moduleIds: [modFe, modBe],
      });

      // 5. Verify modAi disappears from Admin overview, Curator 1 dashboard, and Curator 1 library,
      //    while kept Frontend module preserves its original grantedAt timestamp!
      const adminOverview2 = await service.getStaffLearningAccessOverview(adminActor);
      const cur1After = adminOverview2.curators.find((c: any) => c.userId === curatorActor.id)!;
      expect(cur1After.accessSummary.availableModulesCount).toBe(2);
      expect(
        cur1After.accessSummary.modules.find((m: any) => m.moduleId === modAi)?.accessStatus,
      ).toBe('NO_ACCESS');
      expect(
        cur1After.accessSummary.modules.find((m: any) => m.moduleId === modFe)?.grantedAt,
      ).toBe(originalFeGrantedAt);

      const cur1Dash2 = await service.getMyStaffLearningAccess(curatorActor);
      expect(cur1Dash2.modules.map((m: any) => m.id)).toEqual([modFe, modBe]);
      const cur1Lib2 = await service.getCurriculum(curatorActor, {});
      expect(cur1Lib2.modules.map((m: any) => m.id)).toEqual([modFe, modBe]);

      // 6. Verify Curator 2's access remained completely untouched
      const cur2Dash = await service.getMyStaffLearningAccess(curatorTwoActor);
      expect(cur2Dash.modules.map((m: any) => m.id)).toEqual([modFe, modOps]);

      // 7. Repeat the exact same 3-grant -> verify -> 1-revoke -> isolation checks for Mentors
      await service.setStaffMemberModuleAccess(adminActor, mentorActor.id, {
        moduleIds: [modBe, modAi, modOps],
      });
      await service.setStaffMemberModuleAccess(adminActor, mentorTwoActor.id, {
        moduleIds: [modOps],
      });

      const overviewAfterMentorGrant = await service.getStaffLearningAccessOverview(adminActor);
      const m1Before = overviewAfterMentorGrant.mentors.find((m: any) => m.userId === mentorActor.id)!;
      expect(m1Before.accessSummary.availableModulesCount).toBe(3);
      expect(
        m1Before.accessSummary.modules
          .filter((m: any) => m.accessStatus === 'GRANTED')
          .map((m: any) => m.moduleId),
      ).toEqual([modBe, modAi, modOps]);

      const m1DashBefore = await service.getMyStaffLearningAccess(mentorActor);
      expect(m1DashBefore.modules.map((m: any) => m.id)).toEqual([modBe, modAi, modOps]);

      // Revoke modBe from Mentor 1
      await service.setStaffMemberModuleAccess(adminActor, mentorActor.id, {
        moduleIds: [modAi, modOps],
      });

      const overviewAfterMentorRevoke = await service.getStaffLearningAccessOverview(adminActor);
      const m1After = overviewAfterMentorRevoke.mentors.find((m: any) => m.userId === mentorActor.id)!;
      const m2After = overviewAfterMentorRevoke.mentors.find((m: any) => m.userId === mentorTwoActor.id)!;
      expect(m1After.accessSummary.availableModulesCount).toBe(2);
      expect(
        m1After.accessSummary.modules.find((m: any) => m.moduleId === modBe)?.accessStatus,
      ).toBe('NO_ACCESS');
      expect(m2After.accessSummary.availableModulesCount).toBe(1);

      const m1DashAfter = await service.getMyStaffLearningAccess(mentorActor);
      expect(m1DashAfter.modules.map((m: any) => m.id)).toEqual([modAi, modOps]);
      const m2DashAfter = await service.getMyStaffLearningAccess(mentorTwoActor);
      expect(m2DashAfter.modules.map((m: any) => m.id)).toEqual([modOps]);
      // Curators remained unaffected by Mentor changes
      const cur1Final = await service.getMyStaffLearningAccess(curatorActor);
      expect(cur1Final.modules.map((m: any) => m.id)).toEqual([modFe, modBe]);
    });
  });

  // =========================================================================
  // 3. MEETINGS — NOTES, FOLLOW-UP TASKS, HOMEWORK & NOTIFICATIONS
  // =========================================================================
  describe('3. Meeting Notes, Follow-up Tasks & Homework Integration', () => {
    it('supports draft vs publish without duplicate notifications, hides internal notes from students, and integrates homework with AssignmentsService', async () => {
      const meetingId = '50000000-0000-4000-8000-000000000001';
      let meetingState: any = {
        id: meetingId,
        curatorId: curatorActor.curatorProfileId,
        mentorId: null,
        studentId: studentActor.studentProfileId,
        createdById: curatorActor.id,
        title: 'Essay Planning Session',
        status: MeetingStatus.COMPLETED,
        scheduledStartAt: new Date('2026-12-20T10:00:00.000Z'),
        scheduledEndAt: new Date('2026-12-20T10:30:00.000Z'),
        durationMinutes: 30,
        archivedAt: null,
        meetingSummary: null,
        topicsDiscussed: null,
        studentProgress: null,
        problemsOrQuestions: null,
        additionalComments: null,
        internalStaffNotes: null,
        notesPublished: false,
        notesPublishedAt: null,
        student: { id: studentActor.studentProfileId, userId: studentActor.id, user: { id: studentActor.id, fullName: studentActor.fullName, timezone: 'Asia/Bishkek' } },
        curator: { id: curatorActor.curatorProfileId, userId: curatorActor.id, user: { id: curatorActor.id, fullName: curatorActor.fullName, timezone: 'Asia/Bishkek' } },
        mentor: null,
        followUpTasks: [],
        homeworkAssignments: [],
      };

      const tasksStore: any[] = [];
      const dispatches: any[] = [];
      const createdHomeworkCalls: any[] = [];

      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        meeting: {
          findFirst: jest.fn(async () => ({ ...meetingState, followUpTasks: [...tasksStore] })),
          update: jest.fn(async ({ data }: any) => {
            meetingState = { ...meetingState, ...data };
            return { ...meetingState, followUpTasks: [...tasksStore] };
          }),
        },
        meetingFollowUpTask: {
          count: jest.fn(async () => tasksStore.length),
          create: jest.fn(async ({ data }: any) => {
            const task = { id: `task-${tasksStore.length + 1}`, ...data, archivedAt: null };
            tasksStore.push(task);
            return task;
          }),
          findFirst: jest.fn(async ({ where }: any) => tasksStore.find((t) => t.id === where.id) ?? null),
          update: jest.fn(async ({ where, data }: any) => {
            const t = tasksStore.find((x) => x.id === where.id);
            Object.assign(t, data);
            return t;
          }),
        },
        studentProfile: { update: jest.fn(async () => ({})) },
        activityLog: { create: jest.fn(async () => ({})) },
      };

      const ownershipMock: any = {
        assertCanWriteStudent: jest.fn(async () => undefined),
      };
      const notificationsMock: any = {
        dispatch: jest.fn(async (payload: any) => {
          dispatches.push(payload);
          return payload;
        }),
      };
      const assignmentsServiceMock: any = {
        createForStudent: jest.fn(async (actor: any, studentId: string, dto: any) => {
          createdHomeworkCalls.push({ actor, studentId, dto });
          return { id: 'hw-1', ...dto, studentId };
        }),
      };

      const service = new MeetingsService(
        prismaMock,
        ownershipMock,
        notificationsMock,
        undefined,
        undefined,
        undefined,
        assignmentsServiceMock,
      );

      // 1. Save draft notes + private internal note -> ZERO notifications sent
      const draftRes = await service.saveMeetingNotes(curatorActor, meetingId, {
        meetingSummary: 'Draft summary of essay ideas',
        internalStaffNotes: 'CONFIDENTIAL: needs extra SAT prep',
        publish: false,
      });
      expect(draftRes.notifiedStudent).toBe(false);
      expect(dispatches.length).toBe(0);

      // Student view while draft: sees NO draft notes and NEVER internalStaffNotes
      const studentDraftView = await service.findOne(studentActor, meetingId);
      expect(studentDraftView.meetingSummary).toBeNull();
      expect(studentDraftView.internalStaffNotes).toBeUndefined();

      // 2. Publish notes -> sends ONE notification with link to meeting
      const pubRes = await service.saveMeetingNotes(curatorActor, meetingId, {
        meetingSummary: 'Final summary of essay ideas',
        topicsDiscussed: 'Common App Personal Statement',
        publish: true,
      });
      expect(pubRes.notifiedStudent).toBe(true);
      expect(dispatches.length).toBe(1);
      expect(dispatches[0].eventType).toBe(NotificationEventType.MEETING_NOTES_PUBLISHED);
      expect(dispatches[0].targetHref).toContain(meetingId);

      // 3. Re-saving identical published notes (or changing ONLY internalStaffNotes) sends ZERO duplicate notifications
      const sameSave = await service.saveMeetingNotes(curatorActor, meetingId, {
        meetingSummary: 'Final summary of essay ideas',
        topicsDiscussed: 'Common App Personal Statement',
        internalStaffNotes: 'Updated private note only',
        publish: true,
      });
      expect(sameSave.notifiedStudent).toBe(false);
      expect(dispatches.length).toBe(1);

      // Student sees published notes but NEVER internalStaffNotes
      const studentPublishedView = await service.findOne(studentActor, meetingId);
      expect(studentPublishedView.meetingSummary).toBe('Final summary of essay ideas');
      expect(studentPublishedView.internalStaffNotes).toBeUndefined();

      // Student cannot edit staff notes
      await expect(
        service.saveMeetingNotes(studentActor, meetingId, { meetingSummary: 'Hacked' }),
      ).rejects.toThrow(ForbiddenException);

      // Another student cannot view this student's meeting
      await expect(service.findOne(otherStudentActor, meetingId)).rejects.toThrow(
        ForbiddenException,
      );

      // 4. Create published follow-up task -> notifies student
      const taskRes = await service.createFollowUpTask(curatorActor, meetingId, {
        title: 'Outline 3 essay topics',
        priority: PriorityLevel.HIGH,
        isPublished: true,
      });
      expect(taskRes.notifiedStudent).toBe(true);
      expect(dispatches.length).toBe(2);
      expect(dispatches[1].eventType).toBe(NotificationEventType.MEETING_FOLLOWUP_CREATED);

      // Student cannot edit task title, only mark complete
      await expect(
        service.updateFollowUpTask(studentActor, meetingId, taskRes.task.id, {
          title: 'Changed by student',
        }),
      ).rejects.toThrow(ForbiddenException);
      const completed = await service.updateFollowUpTask(
        studentActor,
        meetingId,
        taskRes.task.id,
        { isCompleted: true },
      );
      expect(completed.task.isCompleted).toBe(true);

      // 5. Create homework -> integrates with AssignmentsService with meetingId linked
      const hwRes = await service.createMeetingHomework(curatorActor, meetingId, {
        title: 'Write First Essay Draft',
        instructions: '650 words in Google Docs',
        deadlineAt: '2027-01-15T23:59:00.000Z',
        priority: PriorityLevel.HIGH,
      });
      expect(hwRes.meetingId).toBe(meetingId);
      expect(createdHomeworkCalls.length).toBe(1);
      expect(createdHomeworkCalls[0].dto.meetingId).toBe(meetingId);
      expect(createdHomeworkCalls[0].studentId).toBe(studentActor.studentProfileId);
    });
  });

  // =========================================================================
  // 4. STUDENT DOCUMENTS — EXTERNAL LINKS, URL SAFETY & PERMISSIONS
  // =========================================================================
  describe('4. Student Documents — External Links & Security', () => {
    it('allows Admin/Curator/Mentor to add valid HTTPS links, rejects unsafe URLs, and blocks students from editing/deleting staff links', async () => {
      const docsStore: any[] = [];
      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        document: {
          create: jest.fn(async ({ data }: any) => {
            const row = {
              id: `doc-${docsStore.length + 1}`,
              ...data,
              uploadedAt: new Date(),
              archivedAt: null,
              uploadedBy: { id: data.uploadedById, fullName: 'Staff User', role: UserRole.CURATOR },
              verifiedBy: null,
              student: { id: data.studentId, user: { fullName: studentActor.fullName } },
            };
            docsStore.push(row);
            return row;
          }),
          findFirst: jest.fn(async ({ where }: any) =>
            docsStore.find((d) => d.id === where.id && !d.archivedAt) ?? null,
          ),
          update: jest.fn(async ({ where, data }: any) => {
            const target = docsStore.find((d) => d.id === where.id);
            Object.assign(target, data);
            return target;
          }),
        },
        activityLog: { create: jest.fn(async () => ({})) },
      };

      const ownershipMock: any = {
        assertCanWriteStudent: jest.fn(async () => undefined),
        assertCanReadStudent: jest.fn(async () => undefined),
      };
      const storageMock: any = {
        isConfigured: () => false,
        getProviderName: () => 'local',
      };

      const service = new DocumentsService(prismaMock, ownershipMock, storageMock);

      // Curator adds valid Google Docs HTTPS link
      const docLink = await service.createLink(curatorActor, {
        studentId: studentActor.studentProfileId!,
        title: 'Essay Draft',
        externalUrl: 'https://docs.google.com/document/d/abc123/edit',
        description: 'Review comments included',
        category: 'Google Docs',
        documentType: DocumentType.ESSAY,
      });
      expect(docLink.sourceType).toBe(DocumentSourceType.LINK);
      expect(docLink.isExternalLink).toBe(true);
      expect(docLink.externalUrl).toBe('https://docs.google.com/document/d/abc123/edit');
      expect(docLink.hasBinaryObject).toBe(false);

      // Rejects javascript: and plain http: links
      await expect(
        service.createLink(adminActor, {
          studentId: studentActor.studentProfileId!,
          title: 'XSS Link',
          externalUrl: 'javascript:alert(1)',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createLink(mentorActor, {
          studentId: studentActor.studentProfileId!,
          title: 'Insecure HTTP Link',
          externalUrl: 'http://example.com/doc',
        }),
      ).rejects.toThrow(BadRequestException);

      // Student cannot add external links
      await expect(
        service.createLink(studentActor, {
          studentId: studentActor.studentProfileId!,
          title: 'Student Link',
          externalUrl: 'https://notion.so/my-notes',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Student cannot edit or archive staff-managed link document
      await expect(
        service.update(studentActor, docLink.id, { title: 'Renamed by Student' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(service.archive(studentActor, docLink.id)).rejects.toThrow(
        ForbiddenException,
      );

      // Admin can edit external link URL and delete it
      const updated = await service.update(adminActor, docLink.id, {
        title: 'Essay Draft v2',
        externalUrl: 'https://www.notion.so/wise/essay-v2',
      });
      expect(updated.title).toBe('Essay Draft v2');
      expect(updated.externalUrl).toBe('https://www.notion.so/wise/essay-v2');
    });
  });

  // =========================================================================
  // 5. MONTHLY AVAILABILITY SCHEDULING — TIMEZONES, IDEMPOTENCY, BOOKED PROTECTION
  // =========================================================================
  describe('5. Monthly Availability Scheduling', () => {
    it('generates January 2027 slots in Asia/Bishkek without duplicates, preserves booked meetings, and enforces host isolation', async () => {
      const slotsStore: any[] = [];
      const schedulesStore: any[] = [];

      // Pre-existing booked meeting slot on Monday 2027-01-04 10:00-11:00 Asia/Bishkek (04:00-05:00 UTC)
      const bookedSlot = {
        id: 'slot-booked-1',
        ownerId: curatorActor.curatorProfileId,
        ownerRole: AvailabilityHostRole.CURATOR,
        curatorId: curatorActor.curatorProfileId,
        mentorId: null,
        date: '2027-01-04',
        startAt: new Date('2027-01-04T04:00:00.000Z'),
        endAt: new Date('2027-01-04T05:00:00.000Z'),
        durationMinutes: 60,
        timezone: 'Asia/Bishkek',
        description: null,
        status: AvailabilitySlotStatus.BOOKED,
        meetingId: 'mtg-booked-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        meeting: {
          id: 'mtg-booked-1',
          title: 'Existing Booked Meeting',
          status: MeetingStatus.SCHEDULED,
          scheduledStartAt: new Date('2027-01-04T04:00:00.000Z'),
          scheduledEndAt: new Date('2027-01-04T05:00:00.000Z'),
          durationMinutes: 60,
          studentId: studentActor.studentProfileId,
          student: { id: studentActor.studentProfileId, user: { fullName: studentActor.fullName, email: studentActor.email } },
        },
      };
      slotsStore.push(bookedSlot);

      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        $executeRaw: jest.fn(async () => 1),
        curatorProfile: {
          findFirst: jest.fn(async () => ({
            id: curatorActor.curatorProfileId,
            userId: curatorActor.id,
            status: CuratorStatus.ACTIVE,
            archivedAt: null,
            user: { id: curatorActor.id, fullName: curatorActor.fullName, email: curatorActor.email, timezone: 'Asia/Bishkek', isActive: true },
          })),
        },
        mentorProfile: {
          findFirst: jest.fn(async () => ({
            id: mentorActor.mentorProfileId,
            userId: mentorActor.id,
            status: MentorStatus.ACTIVE,
            archivedAt: null,
            user: { id: mentorActor.id, fullName: mentorActor.fullName, email: mentorActor.email, timezone: 'Asia/Bishkek', isActive: true },
          })),
        },
        availabilitySlot: {
          findMany: jest.fn(async ({ where }: any) =>
            slotsStore.filter((s) => {
              if (where.ownerRole && s.ownerRole !== where.ownerRole) return false;
              if (where.ownerId && s.ownerId !== where.ownerId) return false;
              if (where.date?.startsWith && !s.date.startsWith(where.date.startsWith)) return false;
              return true;
            }),
          ),
          updateMany: jest.fn(async () => ({ count: 0 })),
          deleteMany: jest.fn(async ({ where }: any) => {
            let count = 0;
            for (let i = slotsStore.length - 1; i >= 0; i--) {
              const s = slotsStore[i];
              if (where.id?.in && !where.id.in.includes(s.id)) continue;
              if (where.status && s.status !== where.status) continue;
              if (where.meetingId === null && s.meetingId !== null) continue;
              if (where.date && typeof where.date === 'string' && s.date !== where.date) continue;
              slotsStore.splice(i, 1);
              count++;
            }
            return { count };
          }),
          createMany: jest.fn(async ({ data }: any) => {
            for (const row of data) {
              slotsStore.push({
                id: `slot-gen-${slotsStore.length + 1}`,
                ...row,
                meetingId: null,
                meeting: null,
                createdAt: new Date(),
                updatedAt: new Date(),
              });
            }
            return { count: data.length };
          }),
          count: jest.fn(async ({ where }: any) =>
            slotsStore.filter(
              (s) =>
                s.ownerId === where.ownerId &&
                s.date === where.date &&
                s.status === where.status,
            ).length,
          ),
        },
        meeting: {
          findMany: jest.fn(async () => [bookedSlot.meeting]),
        },
        monthlyAvailabilitySchedule: {
          findUnique: jest.fn(async ({ where }: any) => {
            const key = where.ownerRole_ownerId_year_month;
            return (
              schedulesStore.find(
                (x) =>
                  x.ownerRole === key.ownerRole &&
                  x.ownerId === key.ownerId &&
                  x.year === key.year &&
                  x.month === key.month,
              ) ?? null
            );
          }),
          upsert: jest.fn(async ({ where, create, update }: any) => {
            const key = where.ownerRole_ownerId_year_month;
            const existing = schedulesStore.find(
              (x) =>
                x.ownerRole === key.ownerRole &&
                x.ownerId === key.ownerId &&
                x.year === key.year &&
                x.month === key.month,
            );
            if (existing) {
              Object.assign(existing, update, { updatedAt: new Date() });
              return existing;
            }
            const created = { id: `sched-${schedulesStore.length + 1}`, ...create, createdAt: new Date(), updatedAt: new Date() };
            schedulesStore.push(created);
            return created;
          }),
        },
        activityLog: { create: jest.fn(async () => ({})) },
      };

      const service = new AvailabilityService(prismaMock);

      const jan2027Schedule = {
        year: 2027,
        month: 1,
        timezone: 'Asia/Bishkek',
        slotDurationMinutes: 60,
        weeklySchedule: {
          '1': { enabled: true, startTime: '10:00', endTime: '14:00', breaks: [{ startTime: '12:00', endTime: '13:00' }] }, // Mon: 10-11, 11-12, 13-14 (3 slots/Mon)
          '2': { enabled: true, startTime: '15:00', endTime: '18:00' }, // Tue: 3 slots/Tue
          '3': { enabled: false },
          '4': { enabled: true, startTime: '10:00', endTime: '12:00' }, // Thu: 2 slots/Thu
          '5': { enabled: false },
          '6': { enabled: false },
          '0': { enabled: false },
        },
        unavailableDates: ['2027-01-12'], // Skip Tuesday Jan 12
      };

      // 1. Preview first (writes nothing to DB)
      const preview = await service.previewMonthlyAvailability(curatorActor, jan2027Schedule);
      expect(preview.summary.toCreateCount).toBeGreaterThan(0);
      expect(preview.summary.skippedBookedConflictsCount).toBe(1); // 2027-01-04 10:00-11:00 booked conflict!
      expect(preview.previewSlots.some((s) => s.date === '2027-01-12')).toBe(false); // Unavailable date skipped!
      expect(preview.previewSlots.every((s) => s.date.startsWith('2027-01-'))).toBe(true); // Only Jan 2027!
      expect(slotsStore.length).toBe(1); // Still only the pre-existing booked slot

      // 2. Generate January 2027
      const gen1 = await service.generateMonthlyAvailability(curatorActor, jan2027Schedule);
      expect(gen1.generationSummary.createdCount).toBe(preview.summary.toCreateCount);
      expect(gen1.generationSummary.preservedBookedCount).toBe(1);
      // Verify exact Asia/Bishkek (+06:00) UTC storage for 2027-01-04 11:00-12:00 -> 05:00-06:00 UTC
      const jan4Eleven = slotsStore.find((s) => s.date === '2027-01-04' && s.startAt.toISOString() === '2027-01-04T05:00:00.000Z');
      expect(jan4Eleven).toBeDefined();
      // Verify break 12:00-13:00 Asia/Bishkek (06:00-07:00 UTC) was NOT generated
      const jan4Break = slotsStore.find((s) => s.date === '2027-01-04' && s.startAt.toISOString() === '2027-01-04T06:00:00.000Z');
      expect(jan4Break).toBeUndefined();

      // 3. Repeating generation creates ZERO duplicates
      const countBeforeRepeat = slotsStore.length;
      const genRepeat = await service.generateMonthlyAvailability(curatorActor, jan2027Schedule);
      expect(genRepeat.generationSummary.createdCount).toBe(0);
      expect(genRepeat.generationSummary.skippedDuplicatesCount).toBe(preview.summary.toCreateCount);
      expect(slotsStore.length).toBe(countBeforeRepeat);

      // 4. Regenerating with updated schedule & replaceUnbookedFutureSlots=true keeps booked meeting intact
      const genRegen = await service.generateMonthlyAvailability(curatorActor, {
        ...jan2027Schedule,
        weeklySchedule: {
          '1': { enabled: true, startTime: '10:00', endTime: '12:00' },
          '2': { enabled: false },
          '3': { enabled: false },
          '4': { enabled: false },
          '5': { enabled: false },
          '6': { enabled: false },
          '0': { enabled: false },
        },
        replaceUnbookedFutureSlots: true,
      });
      expect(genRegen.generationSummary.preservedBookedCount).toBe(1);
      expect(slotsStore.some((s) => s.id === bookedSlot.id && s.status === AvailabilitySlotStatus.BOOKED)).toBe(true);

      // 5. Marking 2027-01-04 unavailable removes unbooked slots on that day while preserving the booked meeting
      const toggleRes = await service.toggleMonthlyUnavailableDate(curatorActor, {
        date: '2027-01-04',
        unavailable: true,
      });
      expect(toggleRes.removedUnbookedCount).toBe(1); // 11:00-12:00 removed
      expect(toggleRes.preservedBookedCount).toBe(1); // 10:00-11:00 booked preserved!

      // 6. Unauthorized cross-staff access is blocked (Curator cannot generate Mentor's slots)
      await expect(
        service.generateMonthlyAvailability(curatorActor, {
          ...jan2027Schedule,
          hostRole: 'MENTOR',
          mentorId: mentorActor.mentorProfileId!,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('skips non-existent DST spring-forward and DST-straddling slots cleanly in America/New_York', async () => {
      const prismaMock: any = {
        curatorProfile: {
          findFirst: jest.fn(async () => ({
            id: curatorActor.curatorProfileId,
            userId: curatorActor.id,
            status: CuratorStatus.ACTIVE,
            archivedAt: null,
            user: { id: curatorActor.id, fullName: curatorActor.fullName, email: curatorActor.email, timezone: 'America/New_York', isActive: true },
          })),
        },
        availabilitySlot: { findMany: jest.fn(async () => []) },
        meeting: { findMany: jest.fn(async () => []) },
      };
      const service = new AvailabilityService(prismaMock);
      // Sunday 2027-03-14 is US DST spring-forward (02:00 -> 03:00 skipped)
      const preview = await service.previewMonthlyAvailability(curatorActor, {
        year: 2027,
        month: 3,
        timezone: 'America/New_York',
        slotDurationMinutes: 30,
        weeklySchedule: {
          '0': { enabled: true, startTime: '01:30', endTime: '03:30' },
        },
      });
      const mar14Slots = preview.previewSlots.filter((s) => s.date === '2027-03-14');
      // 01:30-02:00 (2:00 doesn't exist) and 02:00-02:30 / 02:30-03:00 must be skipped; 03:00-03:30 EDT is valid
      expect(mar14Slots.some((s) => s.startTime === '02:00' || s.startTime === '02:30')).toBe(false);
      expect(mar14Slots.some((s) => s.startTime === '03:00' && s.endTime === '03:30')).toBe(true);
      for (const s of mar14Slots) {
        expect(new Date(s.endAt).getTime() - new Date(s.startAt).getTime()).toBe(30 * 60_000);
      }
    });
  });

  // =========================================================================
  // 6. PHASE 1 CODE-REVIEW SECURITY & EDGE-CASE REGRESSION TESTS
  // =========================================================================
  describe('6. Security & Edge-Case Hardening Regressions', () => {
    it('blocks null-profile Curator from reading Mentor meetings via assertCanAccessMeeting', async () => {
      const nullProfileCurator: AuthenticatedUser = {
        ...curatorActor,
        curatorProfileId: null,
      };
      const prismaMock: any = {
        meeting: {
          findFirst: jest.fn(async () => ({
            id: '50000000-0000-4000-8000-000000000099',
            curatorId: null,
            mentorId: mentorActor.mentorProfileId,
            studentId: studentActor.studentProfileId,
            status: MeetingStatus.SCHEDULED,
            archivedAt: null,
            internalStaffNotes: 'Mentor private note',
          })),
        },
      };
      const service = new MeetingsService(prismaMock, {} as any, {} as any);
      await expect(
        service.findOne(nullProfileCurator, '50000000-0000-4000-8000-000000000099'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('does not notify student when saving changes to already-published meeting notes with publish: false', async () => {
      const dispatches: any[] = [];
      const meetingId = '50000000-0000-4000-8000-000000000088';
      const existingMeeting = {
        id: meetingId,
        curatorId: curatorActor.curatorProfileId,
        mentorId: null,
        studentId: studentActor.studentProfileId,
        title: 'Published Call',
        status: MeetingStatus.COMPLETED,
        archivedAt: null,
        meetingSummary: 'Initial summary',
        topicsDiscussed: null,
        studentProgress: null,
        problemsOrQuestions: null,
        additionalComments: null,
        internalStaffNotes: null,
        notesPublished: true,
        notesPublishedAt: new Date(),
        student: { id: studentActor.studentProfileId, userId: studentActor.id, user: { id: studentActor.id, fullName: studentActor.fullName } },
        curator: { id: curatorActor.curatorProfileId, userId: curatorActor.id, user: { id: curatorActor.id, fullName: curatorActor.fullName } },
        mentor: null,
        followUpTasks: [],
        homeworkAssignments: [],
      };
      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        meeting: {
          findFirst: jest.fn(async () => existingMeeting),
          update: jest.fn(async ({ data }: any) => ({ ...existingMeeting, ...data })),
        },
        studentProfile: { update: jest.fn(async () => ({})) },
        activityLog: { create: jest.fn(async () => ({})) },
      };
      const service = new MeetingsService(
        prismaMock,
        { assertCanWriteStudent: jest.fn(async () => undefined) } as any,
        { dispatch: jest.fn(async (p: any) => { dispatches.push(p); return p; }) } as any,
      );

      const silentSave = await service.saveMeetingNotes(curatorActor, meetingId, {
        meetingSummary: 'Edited summary silently',
        publish: false,
      });
      expect(silentSave.notifiedStudent).toBe(false);
      expect(dispatches.length).toBe(0);
    });

    it('rejects localhost/private IP external document links and blocks Mentor from editing Curator-created links', async () => {
      const curatorDoc = {
        id: 'doc-cur-1',
        studentId: studentActor.studentProfileId,
        uploadedById: curatorActor.id,
        uploadedBy: { id: curatorActor.id, fullName: curatorActor.fullName, role: UserRole.CURATOR },
        sourceType: DocumentSourceType.LINK,
        externalUrl: 'https://docs.google.com/document/d/xyz/edit',
        title: 'Curator Essay Link',
        documentType: DocumentType.ESSAY,
        verificationStatus: VerificationStatus.VERIFIED,
        archivedAt: null,
      };
      const prismaMock: any = {
        document: {
          findFirst: jest.fn(async () => curatorDoc),
        },
      };
      const service = new DocumentsService(
        prismaMock,
        { assertCanWriteStudent: jest.fn(async () => undefined) } as any,
        { isConfigured: () => false, getProviderName: () => 'local' } as any,
      );

      for (const badUrl of [
        'https://localhost/admin',
        'https://127.0.0.1/secret',
        'https://169.254.169.254/latest/meta-data/',
        'https://192.168.1.1/router',
        'https:example.com/malformed',
      ]) {
        await expect(
          service.createLink(adminActor, {
            studentId: studentActor.studentProfileId!,
            title: 'Bad Link',
            externalUrl: badUrl,
          }),
        ).rejects.toThrow(BadRequestException);
      }

      // Assigned Mentor cannot edit or archive Curator-created link on shared student
      await expect(
        service.update(mentorActor, curatorDoc.id, { title: 'Hijacked by Mentor' }),
      ).rejects.toThrow(ForbiddenException);
      await expect(service.archive(mentorActor, curatorDoc.id)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('streams local document from PostgreSQL document_binaries fallback when disk file is absent and throws clear 404 if missing everywhere', async () => {
      const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
      const docRecord = {
        id: '70000000-0000-4000-8000-000000000001',
        studentId: studentActor.studentProfileId,
        uploadedById: studentActor.id,
        sourceType: DocumentSourceType.FILE,
        storageProvider: 'local',
        storageKey: 'private/students/missing-dir/nonexistent-file-test.pdf',
        originalFileName: 'transcript.pdf',
        mimeType: 'application/pdf',
        archivedAt: null,
        resources: [],
      };
      let storedBinary: Buffer | null = pdfBytes;

      const prismaMock: any = {
        document: {
          findFirst: jest.fn(async () => docRecord),
        },
        documentBinary: {
          findUnique: jest.fn(async () =>
            storedBinary ? { documentId: docRecord.id, data: storedBinary } : null,
          ),
        },
      };
      const service = new DocumentsService(
        prismaMock,
        { assertCanReadStudent: jest.fn(async () => undefined) } as any,
        { isConfigured: () => false, getProviderName: () => 'local' } as any,
      );

      // Avoid writing a real file to server/uploads during test; force disk miss cleanly
      jest.spyOn(service as any, 'resolveExistingLocalFilePath').mockReturnValue(null);
      const urlInfo = await service.getPrivateDownloadUrl(studentActor, docRecord.id);
      expect(urlInfo.provider).toBe('local');
      expect(urlInfo.url).toBe(`/api/v1/documents/${docRecord.id}/download`);

      jest.spyOn(service as any, 'resolveLocalFilePath').mockImplementation(() => {
        throw new Error('skip-disk-write-in-unit-test');
      });
      const streamRes = await service.getDownloadStreamOrRedirect(studentActor, docRecord.id);
      expect(streamRes.mode).toBe('buffer');
      if (streamRes.mode === 'buffer') {
        expect(streamRes.buffer.equals(pdfBytes)).toBe(true);
        expect(streamRes.fileName).toBe('transcript.pdf');
      }

      // If missing both on disk and in document_binaries -> clean NotFoundException
      storedBinary = null;
      await expect(
        service.getPrivateDownloadUrl(studentActor, docRecord.id),
      ).rejects.toThrow(/Stored file binary was not found on disk/);
      await expect(
        service.getDownloadStreamOrRedirect(studentActor, docRecord.id),
      ).rejects.toThrow(/Stored file binary was not found on disk/);
    });

    it('supports safe inline preview disposition for browser-renderable documents and falls back to attachment for non-previewable types', async () => {
      const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
      const pdfDoc = {
        id: '70000000-0000-4000-8000-000000000011',
        studentId: studentActor.studentProfileId,
        uploadedById: studentActor.id,
        sourceType: DocumentSourceType.FILE,
        storageProvider: 'local',
        storageKey: 'private/students/demo/transcript.pdf',
        originalFileName: 'transcript.pdf',
        mimeType: 'application/pdf',
        archivedAt: null,
        resources: [],
      };
      const docxDoc = {
        ...pdfDoc,
        id: '70000000-0000-4000-8000-000000000012',
        storageKey: 'private/students/demo/essay.docx',
        originalFileName: 'essay.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
      const s3ImageDoc = {
        ...pdfDoc,
        id: '70000000-0000-4000-8000-000000000013',
        storageProvider: 's3',
        storageKey: 'private/students/demo/scan.png',
        originalFileName: 'scan.png',
        mimeType: 'image/png',
      };

      const docsById = new Map([
        [pdfDoc.id, pdfDoc],
        [docxDoc.id, docxDoc],
        [s3ImageDoc.id, s3ImageDoc],
      ]);

      const getPresignedDownloadUrl = jest.fn(async (key, _ttl, fileName, disposition, contentType) => ({
        url: `https://r2.example.com/${key}?disposition=${disposition}&type=${encodeURIComponent(contentType || '')}&file=${encodeURIComponent(fileName || '')}`,
        expiresInSeconds: 300,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      }));

      const prismaMock: any = {
        document: {
          findFirst: jest.fn(async ({ where }: any) => docsById.get(where.id) || null),
        },
        documentBinary: {
          findUnique: jest.fn(async ({ where }: any) => ({
            documentId: where.documentId,
            data: pdfBytes,
          })),
        },
      };

      const service = new DocumentsService(
        prismaMock,
        { assertCanReadStudent: jest.fn(async () => undefined) } as any,
        {
          isConfigured: () => true,
          getProviderName: () => 's3',
          getPresignedDownloadUrl,
        } as any,
      );

      jest.spyOn(service as any, 'resolveExistingLocalFilePath').mockReturnValue(null);
      jest.spyOn(service as any, 'resolveLocalFilePath').mockImplementation(() => {
        throw new Error('skip-disk-write-in-unit-test');
      });

      // Local PDF with inline disposition -> inline URL + inline stream disposition
      const pdfInlineUrl = await service.getPrivateDownloadUrl(studentActor, pdfDoc.id, 'inline');
      expect(pdfInlineUrl.disposition).toBe('inline');
      expect(pdfInlineUrl.url).toBe(`/api/v1/documents/${pdfDoc.id}/download?disposition=inline`);

      const pdfInlineStream = await service.getDownloadStreamOrRedirect(studentActor, pdfDoc.id, 'inline');
      expect(pdfInlineStream.mode).toBe('buffer');
      expect(pdfInlineStream.disposition).toBe('inline');
      expect(pdfInlineStream.mimeType).toBe('application/pdf');

      // Local DOCX with inline disposition -> falls back to attachment
      const docxInlineUrl = await service.getPrivateDownloadUrl(studentActor, docxDoc.id, 'inline');
      expect(docxInlineUrl.disposition).toBe('attachment');
      expect(docxInlineUrl.url).toBe(`/api/v1/documents/${docxDoc.id}/download`);

      // S3 image with inline disposition -> passes inline + image/png to presigner
      const s3InlineUrl = await service.getPrivateDownloadUrl(studentActor, s3ImageDoc.id, 'inline');
      expect(s3InlineUrl.disposition).toBe('inline');
      expect(getPresignedDownloadUrl).toHaveBeenCalledWith(
        s3ImageDoc.storageKey,
        undefined,
        s3ImageDoc.originalFileName,
        'inline',
        'image/png',
      );
    });

    it('lets Curators and Mentors create, update, complete, and delete private post-meeting Advisor Tasks & Notes while hiding them from Students and other staff', async () => {
      const meetingId = '80000000-0000-4000-8000-000000000001';
      const staffTasksStore: any[] = [];
      const meetingObj = {
        id: meetingId,
        title: 'Strategy Review',
        curatorId: curatorActor.curatorProfileId,
        mentorId: null,
        studentId: studentActor.studentProfileId,
        status: MeetingStatus.COMPLETED,
        archivedAt: null,
        notesPublished: true,
        followUpTasks: [],
        get staffTasks() {
          return staffTasksStore.filter((t) => !t.archivedAt);
        },
      };

      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        meeting: {
          findFirst: jest.fn(async () => ({
            ...meetingObj,
            staffTasks: staffTasksStore.filter((t) => !t.archivedAt),
          })),
        },
        meetingStaffTask: {
          findMany: jest.fn(async ({ where }: any) =>
            staffTasksStore.filter(
              (t) =>
                !t.archivedAt &&
                t.ownerUserId === where.ownerUserId &&
                (!where.meetingId || t.meetingId === where.meetingId) &&
                (where.isCompleted === undefined || t.isCompleted === where.isCompleted),
            ),
          ),
          findFirst: jest.fn(async ({ where }: any) =>
            staffTasksStore.find((t) => t.id === where.id && !t.archivedAt) ?? null,
          ),
          create: jest.fn(async ({ data }: any) => {
            const row = {
              id: `stask-${staffTasksStore.length + 1}`,
              isCompleted: false,
              completedAt: null,
              archivedAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              ...data,
            };
            staffTasksStore.push(row);
            return row;
          }),
          update: jest.fn(async ({ where, data }: any) => {
            const target = staffTasksStore.find((t) => t.id === where.id);
            Object.assign(target, data, { updatedAt: new Date() });
            return target;
          }),
        },
        activityLog: { create: jest.fn(async () => ({})) },
      };

      const service = new MeetingsService(prismaMock, {} as any, {} as any);

      // Student is blocked from all advisor task endpoints
      await expect(service.listStaffTasks(studentActor, {})).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        service.createStaffTask(studentActor, { title: 'Student attempt' }),
      ).rejects.toThrow(ForbiddenException);

      // Curator leaves a private post-meeting task/note for themselves
      const created = await service.createStaffTask(curatorActor, {
        meetingId,
        title: 'Send scholarship checklist',
        notes: 'Include MIT and Stanford links',
        priority: PriorityLevel.HIGH,
      });
      expect(created.task.ownerUserId).toBe(curatorActor.id);
      expect(created.task.meetingId).toBe(meetingId);

      // Curator sees it in their list; Mentor does NOT see Curator's private task
      const curatorList = await service.listStaffTasks(curatorActor, {});
      expect(curatorList.items.length).toBe(1);
      const mentorList = await service.listStaffTasks(mentorActor, {});
      expect(mentorList.items.length).toBe(0);

      // Mentor cannot modify or delete Curator's personal task
      await expect(
        service.updateStaffTask(mentorActor, created.task.id, { isCompleted: true }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.deleteStaffTask(mentorActor, created.task.id),
      ).rejects.toThrow(ForbiddenException);

      // Student viewing meeting details never receives staffTasks
      const studentMeeting = await service.findOne(studentActor, meetingId);
      expect((studentMeeting as any).staffTasks).toBeUndefined();

      // Curator marks complete and then deletes
      const completed = await service.updateStaffTask(curatorActor, created.task.id, {
        isCompleted: true,
      });
      expect(completed.task.isCompleted).toBe(true);
      const deleted = await service.deleteStaffTask(curatorActor, created.task.id);
      expect(deleted.deleted).toBe(true);
      const afterDelete = await service.listStaffTasks(curatorActor, {});
      expect(afterDelete.items.length).toBe(0);
    });
  });
});
