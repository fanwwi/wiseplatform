import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CuratorStatus,
  LearningAccessOverrideType,
  LearningModuleAccessMode,
  LessonAccessMode,
  LessonProgressStatus,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { createVerify, generateKeyPairSync } from 'crypto';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { LearningAccessCacheService } from '../../redis/learning-access-cache.service';
import { StudentGroupsService } from '../students/student-groups.service';
import { StudentLearningAccessAction } from './dto/learning.dto';
import { LearningService } from './learning.service';
import { VideoProviderRegistry } from './video-providers/video-provider.registry';

function decodeBase64UrlJson(segment: string) {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = (4 - (padded.length % 4)) % 4;
  return JSON.parse(Buffer.from(padded + '='.repeat(pad), 'base64').toString('utf8'));
}

describe('WISE Secure Video Player & Playback Authorization Suite', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  const adminActor: AuthenticatedUser = {
    id: 'user-admin',
    email: 'admin@wise.edu',
    role: UserRole.ADMIN,
    fullName: 'WISE Admin',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
  };

  const activeCurator: AuthenticatedUser = {
    id: 'user-curator',
    email: 'curator@wise.edu',
    role: UserRole.CURATOR,
    fullName: 'Active Curator',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: 'cur-1',
  };

  const pendingCurator: AuthenticatedUser = {
    id: 'user-curator-pending',
    email: 'pending@wise.edu',
    role: UserRole.CURATOR,
    fullName: 'Pending Curator',
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: 'cur-pending',
  };

  const studentAuthorized: AuthenticatedUser = {
    id: 'user-stu-1',
    email: 'alice@wise.edu',
    role: UserRole.STUDENT,
    fullName: 'Alice Authorized',
    timezone: 'UTC',
    studentProfileId: 'stu-1',
    curatorProfileId: null,
  };

  const studentUnauthorized: AuthenticatedUser = {
    id: 'user-stu-2',
    email: 'bob@wise.edu',
    role: UserRole.STUDENT,
    fullName: 'Bob Unauthorized',
    timezone: 'UTC',
    studentProfileId: 'stu-2',
    curatorProfileId: null,
  };

  function createHarness(options?: { withMockRedis?: boolean }) {
    const groupAlpha = {
      id: 'grp-alpha',
      name: 'STEM Cohort',
      color: 'BLUE',
      category: 'Cohort',
      parentGroupId: null,
      archivedAt: null,
      parentGroup: null,
    };

    const groupBeta = {
      id: 'grp-beta',
      name: 'Arts Cohort',
      color: 'PURPLE',
      category: 'Cohort',
      parentGroupId: null,
      archivedAt: null,
      parentGroup: null,
    };

    const memberships = [
      {
        id: 'mem-1',
        studentId: 'stu-1',
        groupId: 'grp-alpha',
        leftAt: null as Date | null,
        isPrimary: true,
        group: groupAlpha,
      },
      {
        id: 'mem-2',
        studentId: 'stu-2',
        groupId: 'grp-beta',
        leftAt: null as Date | null,
        isPrimary: true,
        group: groupBeta,
      },
    ];

    const studentProfiles: Record<string, any> = {
      'stu-1': {
        id: 'stu-1',
        status: StudentStatus.ACTIVE,
        archivedAt: null,
        user: { id: 'user-stu-1', fullName: 'Alice Authorized', email: 'alice@wise.edu' },
        groupMemberships: [memberships[0]],
      },
      'stu-2': {
        id: 'stu-2',
        status: StudentStatus.ACTIVE,
        archivedAt: null,
        user: { id: 'user-stu-2', fullName: 'Bob Unauthorized', email: 'bob@wise.edu' },
        groupMemberships: [memberships[1]],
      },
    };

    const lesson1: any = {
      id: 'les-1',
      stageId: 'stg-1',
      title: 'Private Admissions Strategy',
      description: 'Protected multi-part video lesson',
      externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      durationMinutes: 20,
      sortOrder: 0,
      isActive: true,
      accessMode: LessonAccessMode.INHERIT_MODULE,
      archivedAt: null,
      groupAccess: [] as any[],
      studentAccess: [] as any[],
      videos: [
        {
          id: 'vid-1',
          lessonId: 'les-1',
          title: 'Part 1: YouTube Legacy',
          description: null,
          externalVideoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          durationMinutes: 10,
          sortOrder: 0,
        },
        {
          id: 'vid-2',
          lessonId: 'les-1',
          title: 'Part 2: Cloudflare Stream Private',
          description: null,
          externalVideoUrl:
            'https://customer-demo123.cloudflarestream.com/0123456789abcdef0123456789abcdef/iframe',
          durationMinutes: 10,
          sortOrder: 1,
        },
      ],
      quiz: {
        id: 'quiz-1',
        lessonId: 'les-1',
        title: 'Strategy Quiz',
        description: null,
        passingScorePercent: 70,
        maxAttempts: 3,
        retryCooldownMinutes: 0,
        isRequired: true,
        questions: [
          {
            id: 'q-1',
            prompt: 'Q1?',
            options: ['Yes', 'No'],
            correctOptionIndex: 0,
            sortOrder: 0,
          },
        ],
      },
    };

    const lesson2: any = {
      id: 'les-2',
      stageId: 'stg-1',
      title: 'Advanced Essay Secrets',
      description: 'Locked until Lesson 1 quiz passes',
      externalVideoUrl:
        'https://watch.cloudflarestream.com/fedcba9876543210fedcba9876543210',
      durationMinutes: 15,
      sortOrder: 1,
      isActive: true,
      accessMode: LessonAccessMode.INHERIT_MODULE,
      archivedAt: null,
      groupAccess: [] as any[],
      studentAccess: [] as any[],
      videos: [
        {
          id: 'vid-3',
          lessonId: 'les-2',
          title: 'Essay Video',
          description: null,
          externalVideoUrl:
            'https://watch.cloudflarestream.com/fedcba9876543210fedcba9876543210',
          durationMinutes: 15,
          sortOrder: 0,
        },
      ],
      quiz: null,
    };

    const mod1: any = {
      id: 'mod-1',
      title: 'STEM Restricted Module',
      description: 'Restricted to STEM Cohort',
      sortOrder: 0,
      isActive: true,
      accessMode: LearningModuleAccessMode.RESTRICTED,
      archivedAt: null,
      createdById: 'user-admin',
      createdBy: { id: 'user-admin', fullName: 'WISE Admin', email: 'admin@wise.edu' },
      groupAccess: [{ id: 'ga-1', moduleId: 'mod-1', groupId: 'grp-alpha', group: groupAlpha }],
      studentAccess: [] as any[],
      staffAccess: [{ userId: 'user-curator' }] as any[],
      stages: [
        {
          id: 'stg-1',
          moduleId: 'mod-1',
          title: 'Stage 1',
          description: null,
          sortOrder: 0,
          archivedAt: null,
          lessons: [lesson1, lesson2],
        },
      ],
    };

    lesson1.stage = { id: 'stg-1', title: 'Stage 1', archivedAt: null, module: mod1 };
    lesson2.stage = { id: 'stg-1', title: 'Stage 1', archivedAt: null, module: mod1 };

    const lessonProgressStore: any[] = [];
    const videoProgressStore: any[] = [];
    const quizAttemptStore: any[] = [];

    // Lightweight Redis mock implementing GET / SET / INCR / EXPIRE / MGET / EVAL / PIPELINE
    const redisStore = new Map<string, string>();
    const mockRedisClient: any = {
      status: 'ready',
      get: jest.fn(async (k: string) => redisStore.get(k) ?? null),
      mget: jest.fn(async (...keys: string[]) => keys.map((k) => redisStore.get(k) ?? null)),
      incr: jest.fn(async (k: string) => {
        const next = (Number(redisStore.get(k) ?? '0') || 0) + 1;
        redisStore.set(k, String(next));
        return next;
      }),
      expire: jest.fn(async () => 1),
      pipeline: jest.fn(() => {
        const ops: Array<() => Promise<unknown>> = [];
        const pipe = {
          incr: (k: string) => {
            ops.push(() => mockRedisClient.incr(k));
            return pipe;
          },
          expire: () => {
            ops.push(async () => 1);
            return pipe;
          },
          exec: async () => Promise.all(ops.map((fn) => fn())),
        };
        return pipe;
      }),
      eval: jest.fn(async (lua: string, numKeys: number, ...args: string[]) => {
        const keys = args.slice(0, numKeys);
        const argv = args.slice(numKeys);
        if (lua.includes("local dkey = 'wise:learning:authz:d:'")) {
          const gv = redisStore.get(keys[0]) ?? '0';
          const sv = redisStore.get(keys[1]) ?? '0';
          const dkey = `wise:learning:authz:d:${gv}:${sv}:${argv[0]}:${argv[1]}:${argv[2]}`;
          return [gv, sv, redisStore.get(dkey) ?? null];
        }
        if (lua.includes("redis.call('SET', KEYS[3]")) {
          const gv = Number(redisStore.get(keys[0]) ?? '0');
          const sv = Number(redisStore.get(keys[1]) ?? '0');
          if (gv !== Number(argv[0]) || sv !== Number(argv[1])) {
            return 0;
          }
          redisStore.set(keys[2], argv[2]);
          return 1;
        }
        return null;
      }),
    };

    const redisServiceMock: any = options?.withMockRedis
      ? { getClient: () => mockRedisClient }
      : undefined;

    const accessCache = new LearningAccessCacheService(redisServiceMock);
    const providers = new VideoProviderRegistry();

    const prisma: any = {
      curatorProfile: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id === 'cur-1') {
            return { id: 'cur-1', status: CuratorStatus.ACTIVE, archivedAt: null };
          }
          if (where.id === 'cur-pending') {
            return { id: 'cur-pending', status: CuratorStatus.PENDING, archivedAt: null };
          }
          return null;
        }),
      },
      studentProfile: {
        findUnique: jest.fn(async ({ where }: any) => studentProfiles[where.id] ?? null),
        findMany: jest.fn(async ({ where }: any) => {
          const ids: string[] = where?.id?.in ?? Object.keys(studentProfiles);
          return ids
            .map((id) => studentProfiles[id])
            .filter((s) => Boolean(s) && !s.archivedAt);
        }),
      },
      studentGroup: {
        findFirst: jest.fn(async ({ where }: any) => {
          if (where.id === 'grp-alpha') return groupAlpha;
          if (where.id === 'grp-beta') return groupBeta;
          return null;
        }),
        findMany: jest.fn(async ({ where }: any) => {
          const all = [groupAlpha, groupBeta];
          if (where?.id?.in) return all.filter((g) => where.id.in.includes(g.id));
          return all;
        }),
      },
      studentGroupMembership: {
        findMany: jest.fn(async ({ where }: any) =>
          memberships.filter(
            (m) =>
              (!where?.studentId || m.studentId === where.studentId) &&
              m.leftAt === null,
          ),
        ),
        findFirst: jest.fn(async ({ where }: any) =>
          memberships.find(
            (m) =>
              m.groupId === where.groupId &&
              m.studentId === where.studentId &&
              m.leftAt === null,
          ) ?? null,
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const target = memberships.find((m) => m.id === where.id);
          if (target) Object.assign(target, data);
          return target;
        }),
      },
      learningModule: {
        findMany: jest.fn(async () => (mod1.archivedAt || !mod1.isActive ? [] : [mod1])),
        findUnique: jest.fn(async ({ where }: any) => (where.id === mod1.id ? mod1 : null)),
        count: jest.fn(async () => 0),
        update: jest.fn(async ({ data }: any) => {
          Object.assign(mod1, data);
          return mod1;
        }),
      },
      learningModuleGroupAccess: {
        deleteMany: jest.fn(async () => {
          mod1.groupAccess = [];
          return { count: 1 };
        }),
        createMany: jest.fn(async ({ data }: any) => {
          for (const row of data) {
            mod1.groupAccess.push({
              id: `ga-${row.groupId}`,
              moduleId: row.moduleId,
              groupId: row.groupId,
              group: row.groupId === 'grp-alpha' ? groupAlpha : groupBeta,
            });
          }
          return { count: data.length };
        }),
      },
      learningModuleStudentAccess: {
        deleteMany: jest.fn(async ({ where }: any) => {
          mod1.studentAccess = mod1.studentAccess.filter(
            (sa: any) => !where.studentId || sa.studentId !== where.studentId,
          );
          return { count: 1 };
        }),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const sid = where.moduleId_studentId.studentId;
          const existing = mod1.studentAccess.find((sa: any) => sa.studentId === sid);
          if (existing) {
            existing.accessType = update.accessType;
            return existing;
          }
          const created = {
            id: `msa-${sid}`,
            moduleId: create.moduleId,
            studentId: sid,
            accessType: create.accessType,
            student: studentProfiles[sid],
          };
          mod1.studentAccess.push(created);
          return created;
        }),
      },
      videoLesson: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id === lesson1.id) return lesson1;
          if (where.id === lesson2.id) return lesson2;
          return null;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const target = where.id === lesson1.id ? lesson1 : lesson2;
          for (const [k, v] of Object.entries(data)) {
            if (v !== undefined) target[k] = v;
          }
          return target;
        }),
      },
      lessonVideo: {
        update: jest.fn(async ({ where, data }: any) => {
          const v = [...lesson1.videos, ...lesson2.videos].find((x) => x.id === where.id);
          if (v) Object.assign(v, data);
          return v;
        }),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `vid-new-${Date.now()}`, ...data };
          lesson1.videos.push(created);
          return created;
        }),
        deleteMany: jest.fn(async () => ({ count: 0 })),
        findMany: jest.fn(async ({ where }: any) =>
          where.lessonId === lesson1.id ? lesson1.videos : lesson2.videos,
        ),
      },
      videoLessonStudentAccess: {
        deleteMany: jest.fn(async ({ where }: any) => {
          const target = where.lessonId === lesson1.id ? lesson1 : lesson2;
          target.studentAccess = target.studentAccess.filter(
            (sa: any) => sa.studentId !== where.studentId,
          );
          return { count: 1 };
        }),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const target =
            where.lessonId_studentId.lessonId === lesson1.id ? lesson1 : lesson2;
          const sid = where.lessonId_studentId.studentId;
          const existing = target.studentAccess.find((sa: any) => sa.studentId === sid);
          if (existing) {
            existing.accessType = update.accessType;
            return existing;
          }
          const created = {
            id: `lsa-${sid}`,
            lessonId: create.lessonId,
            studentId: sid,
            accessType: create.accessType,
            student: studentProfiles[sid],
          };
          target.studentAccess.push(created);
          return created;
        }),
      },
      videoLessonGroupAccess: {
        deleteMany: jest.fn(async () => ({ count: 0 })),
        createMany: jest.fn(async () => ({ count: 0 })),
      },
      videoLessonProgress: {
        findMany: jest.fn(async ({ where }: any) =>
          lessonProgressStore.filter((p) => p.studentId === where.studentId),
        ),
        findUnique: jest.fn(async ({ where }: any) =>
          lessonProgressStore.find(
            (p) =>
              p.lessonId === where.lessonId_studentId.lessonId &&
              p.studentId === where.lessonId_studentId.studentId,
          ) ?? null,
        ),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const existing = lessonProgressStore.find(
            (p) =>
              p.lessonId === where.lessonId_studentId.lessonId &&
              p.studentId === where.lessonId_studentId.studentId,
          );
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          lessonProgressStore.push(create);
          return create;
        }),
      },
      lessonVideoProgress: {
        findMany: jest.fn(async ({ where }: any) =>
          videoProgressStore.filter(
            (vp) =>
              vp.studentId === where.studentId &&
              (!where.lessonId || vp.lessonId === where.lessonId),
          ),
        ),
        upsert: jest.fn(async ({ where, create, update }: any) => {
          const existing = videoProgressStore.find(
            (vp) =>
              vp.videoId === where.videoId_studentId.videoId &&
              vp.studentId === where.videoId_studentId.studentId,
          );
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          videoProgressStore.push(create);
          return create;
        }),
      },
      quizAttempt: {
        findMany: jest.fn(async ({ where }: any) =>
          quizAttemptStore.filter((a) => a.studentId === where.studentId),
        ),
      },
      activityLog: {
        create: jest.fn(async () => ({ id: 'log-1' })),
        findMany: jest.fn(async () => []),
      },
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };

    const ownership: any = {
      assertCanReadStudent: jest.fn(async () => undefined),
      assertCanWriteStudent: jest.fn(async () => undefined),
      getAssignedStudentIds: jest.fn(async () => ['stu-1', 'stu-2']),
      getActiveCuratorAssignmentRole: jest.fn(async () => 'PRIMARY'),
    };

    const learningService = new LearningService(
      prisma,
      ownership,
      providers,
      accessCache,
    );
    const groupsService = new StudentGroupsService(prisma, ownership, accessCache);

    return {
      learningService,
      groupsService,
      providers,
      accessCache,
      prisma,
      mockRedisClient,
      studentProfiles,
      lesson1,
      lesson2,
      mod1,
      memberships,
    };
  }

  it('never exposes permanent original video URLs in any student-facing API response', async () => {
    const { learningService, accessCache } = createHarness();
    try {
      const curriculum = await learningService.getCurriculum(studentAuthorized, {});
      const serializedCurriculum = JSON.stringify(curriculum);
      expect(serializedCurriculum).not.toContain('youtube.com/watch');
      expect(serializedCurriculum).not.toContain('dQw4w9WgXcQ');
      expect(serializedCurriculum).not.toContain('cloudflarestream.com');
      expect(serializedCurriculum).not.toContain('externalVideoUrl');

      const mod = await learningService.getModuleById(studentAuthorized, 'mod-1');
      expect(JSON.stringify(mod)).not.toContain('externalVideoUrl');
      expect(JSON.stringify(mod)).not.toContain('dQw4w9WgXcQ');

      const lesson = await learningService.getLessonById(studentAuthorized, 'les-1');
      expect(JSON.stringify(lesson)).not.toContain('externalVideoUrl');
      expect(JSON.stringify(lesson)).not.toContain('dQw4w9WgXcQ');
      expect(lesson).toMatchObject({
        id: 'les-1',
        hasVideo: true,
        playbackProtected: true,
      });

      const progress = await learningService.recordLessonProgress(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-1', watchedSeconds: 120, markCompleted: true },
      );
      expect(JSON.stringify(progress)).not.toContain('externalVideoUrl');
      expect(JSON.stringify(progress)).not.toContain('dQw4w9WgXcQ');
    } finally {
      accessCache.onModuleDestroy();
    }
  });

  it('issues privacy-hardened YouTube playback without native controls/popups and attaches dynamic student watermark', async () => {
    process.env.FRONTEND_ORIGIN = 'https://wise.edu';
    process.env.VIDEO_WATERMARK_ENABLED = 'true';
    const { learningService, providers, accessCache } = createHarness();
    try {
      const session = await learningService.requestVideoPlayback(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-1' },
        'https://wise.edu',
      );

      expect(session.provider).toBe('youtube');
      expect(session.protectionLevel).toBe('PRIVACY_ENHANCED_EMBED');
      expect(session.playbackMode).toBe('PRIVACY_EMBED');
      expect(session.embedUrl).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?');
      expect(session.embedUrl).toContain('controls=0');
      expect(session.embedUrl).toContain('rel=0');
      expect(session.embedUrl).toContain('iv_load_policy=3');
      expect(session.embedUrl).toContain('fs=0');
      expect(session.embedUrl).toContain('disablekb=1');
      expect(session.embedUrl).toContain('enablejsapi=1');
      expect(session.embedUrl).toContain('cc_load_policy=0');
      expect(session.embedUrl).not.toContain('cc_lang_pref=');
      expect(session.embedUrl).toContain('origin=https%3A%2F%2Fwise.edu');
      expect(session.embedUrl).not.toContain('watch?v=');
      expect('subtitles' in session).toBe(false);

      // Browser-enforced navigation sandbox must never allow popups or top-navigation
      expect(session.controls.customControlsRequired).toBe(true);
      expect(session.controls.disableDownload).toBe(true);
      expect(session.controls.disableContextMenu).toBe(true);
      expect(session.controls.sandbox).not.toContain('allow-popups');
      expect(session.controls.sandbox).not.toContain('allow-top-navigation');

      // Dynamic student watermark contains authenticated student identity
      expect(session.watermark).toEqual({
        enabled: true,
        text: 'Alice Authorized',
        subtext: 'alice@wise.edu',
      });

      // Short-lived WISE playback JWT verifies cryptographically and rejects tampering
      const verified = providers.verifyWisePlaybackToken(session.playbackToken);
      expect(verified).toMatchObject({
        sub: 'user-stu-1',
        studentId: 'stu-1',
        lessonId: 'les-1',
        videoId: 'vid-1',
        provider: 'youtube',
      });
      expect(providers.verifyWisePlaybackToken(`${session.playbackToken}tamper`)).toBeNull();
    } finally {
      accessCache.onModuleDestroy();
    }
  });

  it('signs genuine RS256 Cloudflare Stream short-lived tokens with downloadable=false and never leaks signing keys or raw UID URL', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    process.env.CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN = 'customer-wiseprod.cloudflarestream.com';
    process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID = 'cf-key-id-987654';
    // Base64-encode PEM just as Cloudflare Stream API returns it
    process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM = Buffer.from(privateKey, 'utf8').toString('base64');
    process.env.VIDEO_PLAYBACK_TOKEN_TTL_SECONDS = '600';

    const { learningService, accessCache } = createHarness();
    try {
      // Complete Part 1 first so Part 2 (Cloudflare Stream) unlocks sequentially
      await learningService.recordLessonProgress(studentAuthorized, 'les-1', {
        videoId: 'vid-1',
        watchedSeconds: 600,
        markCompleted: true,
      });

      const session = await learningService.requestVideoPlayback(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-2' },
      );

      expect(session.provider).toBe('cloudflare_stream');
      expect(session.protectionLevel).toBe('SIGNED_PRIVATE');
      expect(session.playbackMode).toBe('SIGNED_EMBED');
      expect(session.ttlSeconds).toBe(600);
      expect(session.embedUrl).toMatch(
        /^https:\/\/customer-wiseprod\.cloudflarestream\.com\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\/iframe\?/,
      );

      // Raw permanent video UID is NOT in the path and private key is NEVER in response
      expect(session.embedUrl).not.toContain('0123456789abcdef0123456789abcdef');
      expect(JSON.stringify(session)).not.toContain('BEGIN PRIVATE KEY');

      // Extract Cloudflare JWT from iframe URL and verify RS256 signature cryptographically
      const url = new URL(session.embedUrl!);
      const signedJwt = url.pathname.split('/').filter(Boolean)[0];
      const [headerB64, payloadB64, sigB64] = signedJwt.split('.');
      const verifier = createVerify('RSA-SHA256');
      verifier.update(`${headerB64}.${payloadB64}`);
      verifier.end();
      const sigBuf = Buffer.from(
        sigB64.replace(/-/g, '+').replace(/_/g, '/'),
        'base64',
      );
      expect(verifier.verify(publicKey, sigBuf)).toBe(true);

      const header = decodeBase64UrlJson(headerB64);
      const payload = decodeBase64UrlJson(payloadB64);
      expect(header).toEqual({ alg: 'RS256', kid: 'cf-key-id-987654' });
      expect(payload.sub).toBe('0123456789abcdef0123456789abcdef');
      expect(payload.downloadable).toBe(false);
      expect(payload.exp - payload.nbf).toBe(605);
    } finally {
      accessCache.onModuleDestroy();
    }
  });

  it('fails closed when Cloudflare Stream signing credentials are missing', async () => {
    delete process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID;
    delete process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM;

    const { learningService, accessCache } = createHarness();
    try {
      await learningService.recordLessonProgress(studentAuthorized, 'les-1', {
        videoId: 'vid-1',
        watchedSeconds: 600,
        markCompleted: true,
      });

      await expect(
        learningService.requestVideoPlayback(studentAuthorized, 'les-1', {
          videoId: 'vid-2',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    } finally {
      accessCache.onModuleDestroy();
    }
  });

  it('blocks unauthorized groups, locked sequential lessons, locked video parts, and archived students; respects individual ALLOW/DENY overrides', async () => {
    const { learningService, studentProfiles, accessCache } = createHarness();
    try {
      // Bob is in Arts Cohort (not STEM Cohort) -> 403 Forbidden
      await expect(
        learningService.requestVideoPlayback(studentUnauthorized, 'les-1', {
          videoId: 'vid-1',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Alice cannot request locked Part 2 before completing Part 1 -> 403 Forbidden
      await expect(
        learningService.requestVideoPlayback(studentAuthorized, 'les-1', {
          videoId: 'vid-2',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Alice cannot request locked Lesson 2 before passing Lesson 1 quiz -> 403 Forbidden
      await expect(
        learningService.requestVideoPlayback(studentAuthorized, 'les-2', {}),
      ).rejects.toThrow(ForbiddenException);

      // Admin grants Bob individual ALLOW override on Lesson 1 -> Bob can now obtain playback!
      await learningService.setStudentLessonAccess(adminActor, 'stu-2', 'les-1', {
        action: StudentLearningAccessAction.ALLOW,
      });
      const bobPlayback = await learningService.requestVideoPlayback(
        studentUnauthorized,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(bobPlayback.playbackToken).toBeTruthy();

      // Archiving a student immediately blocks playback (after cache invalidation)
      studentProfiles['stu-1'].status = StudentStatus.ARCHIVED;
      studentProfiles['stu-1'].archivedAt = new Date();
      await accessCache.invalidateStudentAccess('stu-1');
      await expect(
        learningService.requestVideoPlayback(studentAuthorized, 'les-1', {
          videoId: 'vid-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    } finally {
      accessCache.onModuleDestroy();
    }
  });

  it('caches playback authorization in Redis to avoid repeated DB queries and immediately revokes access on individual DENY or group removal', async () => {
    const {
      learningService,
      groupsService,
      prisma,
      mockRedisClient,
      accessCache,
    } = createHarness({ withMockRedis: true });

    try {
      // First request: cache miss -> queries DB and caches decision in Redis
      const first = await learningService.requestVideoPlayback(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(first.playbackToken).toBeTruthy();
      expect(prisma.videoLesson.findUnique).toHaveBeenCalledTimes(1);
      expect(mockRedisClient.eval).toHaveBeenCalled();

      // Second request: Redis cache hit -> ZERO additional DB queries!
      const second = await learningService.requestVideoPlayback(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(second.playbackToken).toBeTruthy();
      expect(prisma.videoLesson.findUnique).toHaveBeenCalledTimes(1);

      // Revoke via individual DENY -> bumps student epoch in Redis immediately
      await learningService.setStudentLessonAccess(adminActor, 'stu-1', 'les-1', {
        action: StudentLearningAccessAction.DENY,
      });

      // Next playback request MUST fail immediately with 403 Forbidden (no stale cache!)
      await expect(
        learningService.requestVideoPlayback(studentAuthorized, 'les-1', {
          videoId: 'vid-1',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Restore to INHERIT -> Alice regains access via STEM Cohort group
      await learningService.setStudentLessonAccess(adminActor, 'stu-1', 'les-1', {
        action: StudentLearningAccessAction.INHERIT,
      });
      const restored = await learningService.requestVideoPlayback(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(restored.playbackToken).toBeTruthy();

      // Remove Alice from STEM Cohort via StudentGroupsService -> invalidates cache immediately!
      await groupsService.removeGroupMember(adminActor, 'grp-alpha', 'stu-1');
      await expect(
        learningService.requestVideoPlayback(studentAuthorized, 'les-1', {
          videoId: 'vid-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    } finally {
      accessCache.onModuleDestroy();
    }
  });

  it('preserves ADMIN and active CURATOR management and preview capabilities while blocking pending curators and preserving progress on provider migration', async () => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID = 'cf-mig-key';
    process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM = privateKey;

    const { learningService, accessCache } = createHarness();
    try {
      // Admin retains externalVideoUrl & security inspection metadata in staff endpoints
      const adminLesson: any = await learningService.getLessonById(adminActor, 'les-1');
      expect(adminLesson.videos[0].externalVideoUrl).toBe(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      );
      expect(adminLesson.videos[0].security).toMatchObject({
        provider: 'youtube',
        protectionLevel: 'PRIVACY_ENHANCED_EMBED',
        migrationRecommended: true,
      });
      expect(adminLesson.videos[1].security).toMatchObject({
        provider: 'cloudflare_stream',
        protectionLevel: 'SIGNED_PRIVATE',
        migrationRecommended: false,
      });

      // Admin and active Curator can preview playback (no student watermark)
      const adminPreview = await learningService.requestVideoPlayback(
        adminActor,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(adminPreview.watermark).toBeNull();
      expect(adminPreview.provider).toBe('youtube');

      const curatorPreview = await learningService.requestVideoPlayback(
        activeCurator,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(curatorPreview.watermark).toBeNull();

      // Pending curator cannot preview
      await expect(
        learningService.requestVideoPlayback(pendingCurator, 'les-1', {
          videoId: 'vid-1',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Student completes Part 1 (YouTube), then Admin migrates Part 1 in-place to Cloudflare Stream
      await learningService.recordLessonProgress(studentAuthorized, 'les-1', {
        videoId: 'vid-1',
        watchedSeconds: 600,
        markCompleted: true,
      });

      await learningService.updateLesson(adminActor, 'les-1', {
        videos: [
          {
            id: 'vid-1',
            title: 'Part 1: Migrated to Cloudflare Stream',
            externalVideoUrl:
              'https://watch.cloudflarestream.com/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          },
          {
            id: 'vid-2',
            title: 'Part 2: Cloudflare Stream Private',
            externalVideoUrl:
              'https://customer-demo123.cloudflarestream.com/0123456789abcdef0123456789abcdef/iframe',
          },
        ],
      });

      // Student progress on vid-1 is 100% preserved AND playback now uses Cloudflare Stream signed token!
      const studentAfterMigration: any = await learningService.getLessonById(
        studentAuthorized,
        'les-1',
      );
      expect(studentAfterMigration.videoProgress.completedParts).toBe(1);
      const migratedSession = await learningService.requestVideoPlayback(
        studentAuthorized,
        'les-1',
        { videoId: 'vid-1' },
      );
      expect(migratedSession.provider).toBe('cloudflare_stream');
      expect(migratedSession.protectionLevel).toBe('SIGNED_PRIVATE');

      // Missing lesson returns 404
      await expect(
        learningService.requestVideoPlayback(adminActor, 'non-existent', {}),
      ).rejects.toThrow(NotFoundException);
    } finally {
      accessCache.onModuleDestroy();
    }
  });
});
