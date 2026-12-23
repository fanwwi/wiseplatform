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
import {
  normalizeSubtitleLanguageCode,
  parseAndNormalizeSubtitles,
} from './learning/subtitles.util';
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
  // 1. VIDEO SUBTITLES — PARSING, CRUD, REPLACE, DELETE & PERMISSIONS
  // =========================================================================
  describe('1. Video Subtitles Management', () => {
    it('normalizes SRT to WebVTT and strips XSS HTML tags safely', () => {
      const srt = `1
00:00:01,000 --> 00:00:04,500
Hello <script>alert(1)</script><b>WISE</b> students!

2
00:00:05,000 --> 00:00:08,250
Second caption line.
`;
      const parsed = parseAndNormalizeSubtitles(srt, 'SRT', 'intro-en.srt');
      expect(parsed.sourceFormat).toBe('SRT');
      expect(parsed.cueCount).toBe(2);
      expect(parsed.vttContent).toContain('WEBVTT');
      expect(parsed.vttContent).toContain('00:00:01.000 --> 00:00:04.500');
      expect(parsed.vttContent).toContain('Hello WISE students!');
      expect(parsed.vttContent).not.toContain('<script>');
      expect(normalizeSubtitleLanguageCode('EN_US')).toBe('en-us');
    });

    it('rejects unsupported file extensions and empty/invalid subtitle text', () => {
      expect(() =>
        parseAndNormalizeSubtitles('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi', null, 'bad.exe'),
      ).toThrow(BadRequestException);
      expect(() =>
        parseAndNormalizeSubtitles('just plain text without timestamps', 'VTT', 'bad.vtt'),
      ).toThrow(BadRequestException);
    });

    it('allows Admin/Curator/Mentor to add, edit, replace, delete subtitles and blocks Student writes', async () => {
      const subtitlesStore: any[] = [];
      const lessonId = '30000000-0000-4000-8000-000000000001';
      const videoId = '30000000-0000-4000-8000-000000000002';
      const lessonRecord = {
        id: lessonId,
        title: 'Lesson 1',
        archivedAt: null,
        isActive: true,
        externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        videos: [{ id: videoId, lessonId, externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', sortOrder: 0 }],
        staffAccess: [{ userId: curatorActor.id }, { userId: mentorActor.id }],
        stage: {
          id: 'stage-1',
          archivedAt: null,
          staffAccess: [],
          module: {
            id: 'mod-1',
            archivedAt: null,
            isActive: true,
            staffAccess: [{ userId: curatorActor.id }],
          },
        },
      };

      const prismaMock: any = {
        $transaction: jest.fn(async (fn: any) => fn(prismaMock)),
        videoLesson: {
          findUnique: jest.fn(async () => lessonRecord),
        },
        curatorProfile: {
          findUnique: jest.fn(async () => ({ id: curatorActor.curatorProfileId, status: CuratorStatus.ACTIVE, archivedAt: null })),
        },
        mentorProfile: {
          findUnique: jest.fn(async () => ({ id: mentorActor.mentorProfileId, status: MentorStatus.ACTIVE, archivedAt: null })),
        },
        lessonVideoSubtitle: {
          findFirst: jest.fn(async ({ where }: any) =>
            subtitlesStore.find((s) => {
              if (where.id && typeof where.id === 'string' && s.id !== where.id) return false;
              if (where.id?.not && s.id === where.id.not) return false;
              if (where.lessonId && s.lessonId !== where.lessonId) return false;
              if (where.videoId !== undefined && s.videoId !== where.videoId) return false;
              if (where.languageCode && s.languageCode !== where.languageCode) return false;
              return true;
            }) ?? null,
          ),
          findMany: jest.fn(async () => [...subtitlesStore]),
          updateMany: jest.fn(async ({ data }: any) => {
            for (const s of subtitlesStore) Object.assign(s, data);
            return { count: subtitlesStore.length };
          }),
          create: jest.fn(async ({ data }: any) => {
            const row = {
              id: `sub-${subtitlesStore.length + 1}`,
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            subtitlesStore.push(row);
            return row;
          }),
          update: jest.fn(async ({ where, data }: any) => {
            const target = subtitlesStore.find((s) => s.id === where.id);
            Object.assign(target, data, { updatedAt: new Date() });
            return target;
          }),
          delete: jest.fn(async ({ where }: any) => {
            const idx = subtitlesStore.findIndex((s) => s.id === where.id);
            const [removed] = subtitlesStore.splice(idx, 1);
            return removed;
          }),
        },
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

      // Student cannot create subtitles
      await expect(
        service.createLessonSubtitle(studentActor, lessonId, {
          languageCode: 'en',
          content: 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nStudent hack',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Curator uploads English SRT subtitle file
      const createdEn = await service.uploadLessonSubtitle(
        curatorActor,
        lessonId,
        {
          originalname: 'lesson1-en.srt',
          mimetype: 'text/plain',
          size: 80,
          buffer: Buffer.from('1\n00:00:01,000 --> 00:00:04,000\nWelcome English\n'),
        },
        { languageCode: 'en', isDefault: true },
      );
      expect(createdEn.languageCode).toBe('en');
      expect(createdEn.languageLabel).toBe('English');
      expect(createdEn.vttContent).toContain('Welcome English');

      // Mentor adds Russian subtitle
      const createdRu = await service.createLessonSubtitle(mentorActor, lessonId, {
        languageCode: 'ru',
        content: 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nДобро пожаловать',
      });
      expect(createdRu.languageLabel).toBe('Russian');

      // Edit Russian subtitle content
      const editedRu = await service.updateLessonSubtitle(
        mentorActor,
        lessonId,
        createdRu.id,
        { content: 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nОбновлённые субтитры' },
      );
      expect(editedRu.vttContent).toContain('Обновлённые субтитры');

      // Replace English subtitle file
      const replacedEn = await service.replaceLessonSubtitle(
        adminActor,
        lessonId,
        createdEn.id,
        {
          originalname: 'lesson1-en-v2.vtt',
          mimetype: 'text/vtt',
          size: 90,
          buffer: Buffer.from('WEBVTT\n\n00:00:02.000 --> 00:00:06.000\nReplaced English v2\n'),
        },
        {},
      );
      expect(replacedEn.vttContent).toContain('Replaced English v2');
      expect(replacedEn.originalFileName).toBe('lesson1-en-v2.vtt');

      // Playback session includes both subtitle tracks
      const playback = await service.requestVideoPlayback(adminActor, lessonId, {});
      expect(playback.subtitles?.length).toBe(2);

      // Delete Russian subtitle
      const deleted = await service.deleteLessonSubtitle(adminActor, lessonId, createdRu.id);
      expect(deleted.deleted).toBe(true);
      expect(subtitlesStore.length).toBe(1);
      expect(accessCacheMock.invalidateGlobalAccess).toHaveBeenCalled();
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
    it('strips multi-line <script> tags and rejects malformed ":" subtitle timestamps', () => {
      const malicious = `WEBVTT

00:00:01.000 --> 00:00:04.000
Safe text
<script>
alert("xss");
</script>
More text

: --> 00:00:06.000
Bad timestamp cue
`;
      const parsed = parseAndNormalizeSubtitles(malicious, 'VTT', 'test.vtt');
      expect(parsed.cueCount).toBe(1);
      expect(parsed.vttContent).not.toContain('alert(');
      expect(parsed.vttContent).not.toContain('<script>');
      expect(parsed.vttContent).toContain('Safe text');
      expect(parsed.vttContent).toContain('More text');
    });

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
  });
});
