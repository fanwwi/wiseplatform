import { INestApplication } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { StudentStatus } from '@prisma/client';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

describe('Admin Students Server-Side Pagination, Filters, Sorting & Mutations (E2E)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let adminCookies: string[];

  const tag = `pag-${Date.now().toString(36)}`;
  let curatorAId: string;
  let curatorBId: string;
  const createdStudentIds: string[] = [];

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    moduleRef = setup.moduleRef;
    prisma = moduleRef.get(PrismaService);

    const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
    adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);

    // Create two test curators for curator filtering (activate them per Feature 1 PENDING flow)
    const createCurator = async (label: string) => {
      const email = `curator-${label}.${tag}@wise.edu`;
      const password = 'CuratorPagPass123!';
      const res = await request(app.getHttpServer())
        .post('/api/v1/curators')
        .set('Cookie', adminCookies)
        .send({
          email,
          password,
          fullName: `Pagination Curator ${label}`,
          capacity: 25,
        })
        .expect(201);
      const curCookies = await loginAndGetCookies(app, email, password);
      await request(app.getHttpServer())
        .post('/api/v1/curators/me/activate')
        .set('Cookie', curCookies)
        .expect(200);
      return res.body.id as string;
    };

    curatorAId = await createCurator('alpha');
    curatorBId = await createCurator('beta');

    // Create 11 test students across curators, majors, and statuses:
    // - 5 assigned to Curator A (active)
    // - 3 assigned to Curator B (1 will be archived -> 2 active, 1 archived)
    // - 3 unassigned (active)
    const specs = [
      { idx: '01', name: 'Aaron Alpha', major: 'Physics', curatorId: curatorAId },
      { idx: '02', name: 'Bella Beta', major: 'Computer Science', curatorId: curatorAId },
      { idx: '03', name: 'Caleb Gamma', major: 'Computer Science', curatorId: curatorAId },
      { idx: '04', name: 'Diana Delta', major: 'Mathematics', curatorId: curatorAId },
      { idx: '05', name: 'Ethan Epsilon', major: 'Economics', curatorId: curatorAId },
      { idx: '06', name: 'Fiona Zeta', major: 'Computer Science', curatorId: curatorBId },
      { idx: '07', name: 'George Eta', major: 'Biology', curatorId: curatorBId },
      { idx: '08', name: 'Hannah Theta', major: 'History', curatorId: curatorBId }, // will archive
      { idx: '09', name: 'Ivan Iota', major: 'Computer Science', curatorId: undefined },
      { idx: '10', name: 'Julia Kappa', major: 'Mathematics', curatorId: undefined },
      { idx: '11', name: 'Kevin Lambda', major: 'Economics', curatorId: undefined },
    ];

    for (const s of specs) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/students')
        .set('Cookie', adminCookies)
        .send({
          email: `stu-${s.idx}.${tag}@student.wise.edu`,
          fullName: `${s.name} ${tag}`,
          major: s.major,
          country: 'Kyrgyzstan',
          targetCountry: 'United States',
          ...(s.curatorId ? { primaryCuratorId: s.curatorId } : {}),
        })
        .expect(201);
      createdStudentIds.push(res.body.student.id as string);
    }

    // Archive student #08 (index 7)
    await request(app.getHttpServer())
      .post(`/api/v1/students/${createdStudentIds[7]}/archive`)
      .set('Cookie', adminCookies)
      .expect(200);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanupTestUsersByTag(prisma, tag);
    }
    if (app) {
      await app.close();
    }
  });

  it('paginates page 1, page 2, last page, and out-of-range page accurately with zero duplicates or skips', async () => {
    // Filter by unique tag so assertions are deterministic regardless of existing real students
    const page1 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, includeArchived: true, page: 1, limit: 4 })
      .expect(200);

    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 4,
      total: 11,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: false,
    });
    expect(page1.body.data).toHaveLength(4);

    const page2 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, includeArchived: true, page: 2, limit: 4 })
      .expect(200);

    expect(page2.body.meta).toEqual({
      page: 2,
      limit: 4,
      total: 11,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
    expect(page2.body.data).toHaveLength(4);

    const page3 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, includeArchived: true, page: 3, limit: 4 })
      .expect(200);

    expect(page3.body.meta).toEqual({
      page: 3,
      limit: 4,
      total: 11,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
    expect(page3.body.data).toHaveLength(3);

    // Verify union of pages 1..3 has exact 11 unique student IDs (no duplicates, no skips)
    const allIds = [
      ...page1.body.data,
      ...page2.body.data,
      ...page3.body.data,
    ].map((s: { id: string }) => s.id);
    expect(new Set(allIds).size).toBe(11);
    expect(allIds.sort()).toEqual([...createdStudentIds].sort());

    // Out-of-range page returns empty data array with accurate total and totalPages
    const outOfRange = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, includeArchived: true, page: 99, limit: 4 })
      .expect(200);

    expect(outOfRange.body.data).toEqual([]);
    expect(outOfRange.body.meta).toEqual({
      page: 99,
      limit: 4,
      total: 11,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('combines search, status, archived, curator, and unassigned filters accurately with pagination', async () => {
    // Active only (10 active of 11)
    const activeRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, status: StudentStatus.ACTIVE, page: 2, limit: 4 })
      .expect(200);
    expect(activeRes.body.meta.total).toBe(10);
    expect(activeRes.body.meta.totalPages).toBe(3);
    expect(activeRes.body.data).toHaveLength(4);

    // Archived only (works even when includeArchived is omitted for Admin!)
    const archivedRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, status: StudentStatus.ARCHIVED, page: 1, limit: 5 })
      .expect(200);
    expect(archivedRes.body.meta.total).toBe(1);
    expect(archivedRes.body.meta.totalPages).toBe(1);
    expect(archivedRes.body.data[0].id).toBe(createdStudentIds[7]);

    // Curator A filter (5 active students -> 2 pages at limit=3)
    const curAPage1 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, curatorId: curatorAId, page: 1, limit: 3 })
      .expect(200);
    const curAPage2 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, curatorId: curatorAId, page: 2, limit: 3 })
      .expect(200);
    expect(curAPage1.body.meta.total).toBe(5);
    expect(curAPage1.body.data).toHaveLength(3);
    expect(curAPage2.body.data).toHaveLength(2);
    expect(
      new Set([
        ...curAPage1.body.data.map((s: { id: string }) => s.id),
        ...curAPage2.body.data.map((s: { id: string }) => s.id),
      ]).size,
    ).toBe(5);

    // Unassigned filter (3 unassigned active students)
    const unassignedRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, status: StudentStatus.ACTIVE, unassignedOnly: true, page: 1, limit: 2 })
      .expect(200);
    expect(unassignedRes.body.meta.total).toBe(3);
    expect(unassignedRes.body.meta.totalPages).toBe(2);
    expect(unassignedRes.body.data).toHaveLength(2);

    // Search narrowing to Computer Science students (4 students total)
    const csRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: 'Computer Science', curatorId: curatorAId, page: 1, limit: 10 })
      .expect(200);
    expect(csRes.body.meta.total).toBe(2);
  });

  it('maintains deterministic stable sorting across pages even when primary sort values tie', async () => {
    // All 10 active test students have cachedProgressPercent = 0 (complete tie!)
    // Stable secondary tie-breaker ({ id: 'asc' }) must prevent any duplicate or skipped records.
    const p1 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({
        search: tag,
        status: StudentStatus.ACTIVE,
        sortBy: 'cachedProgressPercent',
        sortOrder: 'desc',
        page: 1,
        limit: 4,
      })
      .expect(200);
    const p2 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({
        search: tag,
        status: StudentStatus.ACTIVE,
        sortBy: 'cachedProgressPercent',
        sortOrder: 'desc',
        page: 2,
        limit: 4,
      })
      .expect(200);
    const p3 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({
        search: tag,
        status: StudentStatus.ACTIVE,
        sortBy: 'cachedProgressPercent',
        sortOrder: 'desc',
        page: 3,
        limit: 4,
      })
      .expect(200);

    const ids = [...p1.body.data, ...p2.body.data, ...p3.body.data].map(
      (s: { id: string }) => s.id,
    );
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);

    // Name ascending sorting across pages
    const nameP1 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({
        search: tag,
        status: StudentStatus.ACTIVE,
        sortBy: 'fullName',
        sortOrder: 'asc',
        page: 1,
        limit: 5,
      })
      .expect(200);
    const nameP2 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({
        search: tag,
        status: StudentStatus.ACTIVE,
        sortBy: 'fullName',
        sortOrder: 'asc',
        page: 2,
        limit: 5,
      })
      .expect(200);

    const names = [...nameP1.body.data, ...nameP2.body.data].map(
      (s: { user: { fullName: string } }) => s.user.fullName,
    );
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('updates pagination totals immediately after creating and archiving a student', async () => {
    const beforeRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, status: StudentStatus.ACTIVE, page: 1, limit: 10 })
      .expect(200);
    expect(beforeRes.body.meta.total).toBe(10);
    expect(beforeRes.body.meta.totalPages).toBe(1);

    // Create 11th active student -> total becomes 11, totalPages becomes 2
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', adminCookies)
      .send({
        email: `stu-12.${tag}@student.wise.edu`,
        fullName: `Liam Mu ${tag}`,
        primaryCuratorId: curatorBId,
      })
      .expect(201);
    const extraId = createRes.body.student.id as string;

    const afterCreate = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, status: StudentStatus.ACTIVE, page: 2, limit: 10 })
      .expect(200);
    expect(afterCreate.body.meta.total).toBe(11);
    expect(afterCreate.body.meta.totalPages).toBe(2);
    expect(afterCreate.body.data).toHaveLength(1);

    // Archive the newly created student -> active total drops back to 10, totalPages drops to 1
    await request(app.getHttpServer())
      .post(`/api/v1/students/${extraId}/archive`)
      .set('Cookie', adminCookies)
      .expect(200);

    const afterArchivePage2 = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', adminCookies)
      .query({ search: tag, status: StudentStatus.ACTIVE, page: 2, limit: 10 })
      .expect(200);
    expect(afterArchivePage2.body.meta.total).toBe(10);
    expect(afterArchivePage2.body.meta.totalPages).toBe(1);
    expect(afterArchivePage2.body.data).toHaveLength(0);
  });
});
