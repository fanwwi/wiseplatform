import { INestApplication } from '@nestjs/common';
import { CuratorAssignmentRole, CuratorStatus, UserRole } from '@prisma/client';
import request from 'supertest';
import { hashPasswordArgon2id } from '../src/common/utils/password-hash.util';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

describe('Student Roadmap Integration (E2E — Real PostgreSQL Persistence & RBAC)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runTag = `roadmap-e2e-${Date.now()}`;
  const testPassword = 'RoadmapTest!2026';

  let adminEmail: string;
  let adminPassword: string;

  const primaryCuratorEmail = `primary.${runTag}@wise.edu`;
  const secondaryCuratorEmail = `secondary.${runTag}@wise.edu`;
  const otherCuratorEmail = `other.${runTag}@wise.edu`;
  const studentEmail = `student.${runTag}@wise.edu`;

  let studentProfileId: string;

  beforeAll(async () => {
    const setup = await createTestApp({ nodeEnv: 'test' });
    app = setup.app;
    prisma = setup.moduleRef.get(PrismaService);
    adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
    adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';

    const passwordHash = await hashPasswordArgon2id(testPassword);

    const [primaryCurUser, secondaryCurUser, otherCurUser, studentUser] =
      await Promise.all([
        prisma.user.create({
          data: {
            email: primaryCuratorEmail,
            passwordHash,
            role: UserRole.CURATOR,
            fullName: 'Primary Roadmap Curator',
            initials: 'PR',
            isActive: true,
            curatorProfile: {
              create: {
                status: CuratorStatus.ACTIVE,
                activatedAt: new Date(),
                capacity: 10,
              },
            },
          },
          include: { curatorProfile: true },
        }),
        prisma.user.create({
          data: {
            email: secondaryCuratorEmail,
            passwordHash,
            role: UserRole.CURATOR,
            fullName: 'Secondary Roadmap Curator',
            initials: 'SR',
            isActive: true,
            curatorProfile: {
              create: {
                status: CuratorStatus.ACTIVE,
                activatedAt: new Date(),
                capacity: 10,
              },
            },
          },
          include: { curatorProfile: true },
        }),
        prisma.user.create({
          data: {
            email: otherCuratorEmail,
            passwordHash,
            role: UserRole.CURATOR,
            fullName: 'Unassigned Roadmap Curator',
            initials: 'UR',
            isActive: true,
            curatorProfile: {
              create: {
                status: CuratorStatus.ACTIVE,
                activatedAt: new Date(),
                capacity: 10,
              },
            },
          },
          include: { curatorProfile: true },
        }),
        prisma.user.create({
          data: {
            email: studentEmail,
            passwordHash,
            role: UserRole.STUDENT,
            fullName: 'Roadmap E2E Student',
            initials: 'RS',
            isActive: true,
            studentProfile: {
              create: {
                country: 'Kyrgyzstan',
                city: 'Bishkek',
                major: 'Computer Science',
              },
            },
          },
          include: { studentProfile: true },
        }),
      ]);

    studentProfileId = studentUser.studentProfile!.id;

    await prisma.curatorStudentAssignment.createMany({
      data: [
        {
          curatorId: primaryCurUser.curatorProfile!.id,
          studentId: studentProfileId,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
        },
        {
          curatorId: secondaryCurUser.curatorProfile!.id,
          studentId: studentProfileId,
          assignmentRole: CuratorAssignmentRole.SECONDARY,
          isActive: true,
        },
      ],
    });
  }, 30000);

  afterAll(async () => {
    if (prisma) {
      await cleanupTestUsersByTag(prisma, runTag);
    }
    if (app) {
      await app.close();
    }
  });

  it('enforces full Roadmap CRUD, URL validation, RBAC, and persistence across reload & re-login', async () => {
    const adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);
    const primaryCookies = await loginAndGetCookies(app, primaryCuratorEmail, testPassword);
    const secondaryCookies = await loginAndGetCookies(app, secondaryCuratorEmail, testPassword);
    const otherCookies = await loginAndGetCookies(app, otherCuratorEmail, testPassword);
    const studentCookies = await loginAndGetCookies(app, studentEmail, testPassword);

    // 1. Initially no roadmap
    const initialRes = await request(app.getHttpServer())
      .get(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(initialRes.body.roadmapUrl).toBeNull();

    // 2. Rejects unsafe URLs with 400
    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', adminCookies)
      .send({ roadmapUrl: 'javascript:alert(1)' })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', adminCookies)
      .send({ roadmapUrl: 'ftp://example.com/roadmap' })
      .expect(400);

    // 3. ADMIN adds valid Roadmap URL
    const v1Url = 'https://docs.google.com/document/d/wise-student-roadmap-v1';
    const adminAddRes = await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', adminCookies)
      .send({ roadmapUrl: v1Url })
      .expect(200);
    expect(adminAddRes.body.roadmapUrl).toBe(v1Url);

    // Appears in Admin student list and Curator assigned students list
    const adminListRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .query({ search: studentEmail })
      .set('Cookie', adminCookies)
      .expect(200);
    expect(adminListRes.body.data[0].roadmapUrl).toBe(v1Url);

    const curatorListRes = await request(app.getHttpServer())
      .get('/api/v1/curators/me/students')
      .set('Cookie', primaryCookies)
      .expect(200);
    const assignedRow = curatorListRes.body.data.find(
      (r: any) => r.student?.id === studentProfileId,
    );
    expect(assignedRow.student.roadmapUrl).toBe(v1Url);

    // 4. PRIMARY CURATOR edits/replaces Roadmap URL for assigned student
    const v2Url = 'https://notion.so/wise-platform/roadmap-updated-v2';
    const curatorEditRes = await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', primaryCookies)
      .send({ roadmapUrl: v2Url })
      .expect(200);
    expect(curatorEditRes.body.roadmapUrl).toBe(v2Url);

    // 5. Unassigned CURATOR and SECONDARY CURATOR are forbidden from modifying Roadmap
    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', otherCookies)
      .send({ roadmapUrl: 'https://example.com/unassigned' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', secondaryCookies)
      .send({ roadmapUrl: 'https://example.com/secondary' })
      .expect(403);

    // Secondary curator can still read it
    const secondaryGetRes = await request(app.getHttpServer())
      .get(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', secondaryCookies)
      .expect(200);
    expect(secondaryGetRes.body.roadmapUrl).toBe(v2Url);

    // 6. STUDENT can view own Roadmap but is strictly forbidden from editing or removing it
    const studentGetRes = await request(app.getHttpServer())
      .get(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', studentCookies)
      .expect(200);
    expect(studentGetRes.body.roadmapUrl).toBe(v2Url);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', studentCookies)
      .send({ roadmapUrl: 'https://example.com/student-override' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', studentCookies)
      .send({ roadmapUrl: null })
      .expect(403);

    // Student updating allowed personal field keeps roadmapUrl intact
    await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', studentCookies)
      .send({ city: 'Osh' })
      .expect(200);

    // 7. Re-login verifies persistence in PostgreSQL
    const freshAdminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);
    const freshStudentCookies = await loginAndGetCookies(app, studentEmail, testPassword);

    const afterReloginAdmin = await request(app.getHttpServer())
      .get(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', freshAdminCookies)
      .expect(200);
    expect(afterReloginAdmin.body.roadmapUrl).toBe(v2Url);
    expect(afterReloginAdmin.body.city).toBe('Osh');

    const afterReloginStudent = await request(app.getHttpServer())
      .get(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', freshStudentCookies)
      .expect(200);
    expect(afterReloginStudent.body.roadmapUrl).toBe(v2Url);

    // 8. PRIMARY CURATOR removes Roadmap link -> persists as null after reload
    const removeRes = await request(app.getHttpServer())
      .patch(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', primaryCookies)
      .send({ roadmapUrl: null })
      .expect(200);
    expect(removeRes.body.roadmapUrl).toBeNull();

    const afterRemoveReload = await request(app.getHttpServer())
      .get(`/api/v1/students/${studentProfileId}`)
      .set('Cookie', freshAdminCookies)
      .expect(200);
    expect(afterRemoveReload.body.roadmapUrl).toBeNull();
  }, 30000);
});
