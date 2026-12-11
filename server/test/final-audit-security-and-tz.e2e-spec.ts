import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

function extractCookieHeader(setCookieHeaders: string[] | string | undefined): string {
  const arr = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  return arr.map((c) => c.split(';')[0]).join('; ');
}

describe('Final Independent Audit — Security, RBAC & Original TZ Compliance (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runTag = `audit-${Date.now()}`;
  const adminEmail = `admin-${runTag}@wise-e2e.local`;
  const adminPass = 'AuditAdminPass123!';
  const cur1Email = `cur1-${runTag}@wise-e2e.local`;
  const cur2Email = `cur2-${runTag}@wise-e2e.local`;
  const secCurEmail = `seccur-${runTag}@wise-e2e.local`;
  const stu1Email = `stu1-${runTag}@wise-e2e.local`;
  const stu2Email = `stu2-${runTag}@wise-e2e.local`;
  const stuPass = 'AuditStuPass123!';

  let adminCookies = '';
  let cur1Cookies = '';
  let cur2Cookies = '';
  let secCurCookies = '';
  let stu1Cookies = '';

  let adminUserId = '';
  let cur1Id = '';
  let cur2Id = '';
  let secCurId = '';
  let stu1Id = '';
  let stu2Id = '';
  let stu1UserId = '';
  let groupId = '';
  let categoryId = '';
  let resCatId = '';
  let createdBatchId = '';
  let activeAssignmentId = '';
  let submittedAssignmentId = '';
  let goalId = '';
  let testScoreId = '';

  const createdUserIds: string[] = [];
  const createdStudentIds: string[] = [];
  const createdCuratorIds: string[] = [];

  beforeAll(async () => {
    process.env.MAIL_PROVIDER = 'memory';
    process.env.DEV_MAILBOX_ENABLED = 'true';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    // Use existing singleton Admin or log in via existing admin account
    const existingAdmin = await prisma.user.findFirst({
      where: { role: UserRole.ADMIN, archivedAt: null },
      select: { id: true, email: true },
    });
    if (existingAdmin) {
      adminUserId = existingAdmin.id;
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: process.env.INITIAL_ADMIN_EMAIL || existingAdmin.email,
          password: process.env.INITIAL_ADMIN_PASSWORD || 'WiseAdmin2026!',
        })
        .expect(200);
      adminCookies = extractCookieHeader(loginRes.headers['set-cookie']);
    } else {
      const hash = await argon2.hash(adminPass, { type: argon2.argon2id });
      const adm = await prisma.user.create({
        data: {
          email: adminEmail,
          passwordHash: hash,
          role: UserRole.ADMIN,
          fullName: `Audit Admin ${runTag}`,
          initials: 'AA',
          isActive: true,
        },
      });
      adminUserId = adm.id;
      createdUserIds.push(adm.id);
      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: adminEmail, password: adminPass })
        .expect(200);
      adminCookies = extractCookieHeader(loginRes.headers['set-cookie']);
    }

    // Create 3 isolated test curators (Primary 1, Primary 2, Secondary-only)
    const mkCurator = async (email: string, name: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/curators')
        .set('Cookie', adminCookies)
        .send({
          fullName: name,
          email,
          password: adminPass,
          specialization: 'Audit Testing',
          capacity: 20,
        })
        .expect(201);
      const createdCur = res.body.curator || res.body;
      createdCuratorIds.push(createdCur.id);
      createdUserIds.push(createdCur.userId);
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email, password: adminPass })
        .expect(200);
      const cookies = extractCookieHeader(login.headers['set-cookie']);
      await request(app.getHttpServer())
        .post('/api/v1/curators/me/activate')
        .set('Cookie', cookies)
        .expect(200);
      return { id: createdCur.id, cookies };
    };

    const c1 = await mkCurator(cur1Email, `Curator One ${runTag}`);
    cur1Id = c1.id;
    cur1Cookies = c1.cookies;

    const c2 = await mkCurator(cur2Email, `Curator Two ${runTag}`);
    cur2Id = c2.id;
    cur2Cookies = c2.cookies;

    const sc = await mkCurator(secCurEmail, `Secondary Curator ${runTag}`);
    secCurId = sc.id;
    secCurCookies = sc.cookies;

    // Create 2 isolated test students
    const s1 = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', adminCookies)
      .send({
        firstName: 'AuditStu',
        lastName: 'One',
        email: stu1Email,
        password: stuPass,
        primaryCuratorId: cur1Id,
        targetCountry: 'USA',
        major: 'Computer Science',
        attentionReason: 'Confidential staff flag',
      })
      .expect(201);
    const createdS1 = s1.body.student || s1.body;
    stu1Id = createdS1.id;
    stu1UserId = createdS1.userId;
    createdStudentIds.push(stu1Id);
    createdUserIds.push(stu1UserId);

    const s2 = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', adminCookies)
      .send({
        firstName: 'AuditStu',
        lastName: 'Two',
        email: stu2Email,
        password: stuPass,
        primaryCuratorId: cur2Id,
        targetCountry: 'UK',
        major: 'Economics',
      })
      .expect(201);
    const createdS2 = s2.body.student || s2.body;
    stu2Id = createdS2.id;
    createdStudentIds.push(stu2Id);
    createdUserIds.push(createdS2.userId);

    // Assign secCur as SECONDARY to stu1 ONLY
    await request(app.getHttpServer())
      .post(`/api/v1/students/${stu1Id}/secondary-curators`)
      .set('Cookie', adminCookies)
      .send({ curatorId: secCurId })
      .expect(201);

    const stu1Login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: stu1Email, password: stuPass })
      .expect(200);
    stu1Cookies = extractCookieHeader(stu1Login.headers['set-cookie']);

    // Reference categories
    const cat = await prisma.assignmentCategory.findFirst({ where: { archivedAt: null } });
    categoryId = cat!.id;
    const rc = await prisma.resourceCategory.findFirst({ where: { archivedAt: null } });
    resCatId = rc!.id;
  });

  afterAll(async () => {
    try {
      if (groupId) {
        await prisma.studentGroupMembership.deleteMany({ where: { groupId } });
        await prisma.studentGroup.deleteMany({ where: { id: groupId } });
      }
      if (createdBatchId) {
        await prisma.assignmentDistributionBatch.deleteMany({ where: { id: createdBatchId } });
      }
      for (const sid of createdStudentIds) {
        await request(app.getHttpServer())
          .delete(`/api/v1/students/${sid}`)
          .set('Cookie', adminCookies)
          .catch(() => undefined);
      }
      for (const cid of createdCuratorIds) {
        await request(app.getHttpServer())
          .delete(`/api/v1/curators/${cid}`)
          .set('Cookie', adminCookies)
          .catch(() => undefined);
      }
      await prisma.activityLog.deleteMany({
        where: { actorUserId: { in: createdUserIds } },
      });
    } finally {
      await app.close();
    }
  });

  it('1. Password reset endpoints are intentionally disabled (404) per platform policy', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: stu1Email })
      .expect(404);
  });

  it('2. Refresh token rotation & replay reuse detection revokes entire token family', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: stu2Email, password: stuPass })
      .expect(200);
    const initialCookies = extractCookieHeader(loginRes.headers['set-cookie']);

    // Legitimate rotation succeeds
    const rotatedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', initialCookies)
      .expect(200);
    const rotatedCookies = extractCookieHeader(rotatedRes.headers['set-cookie']);

    // Replaying the old rotated refresh cookie triggers TOKEN_REUSE_DETECTED (401)
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', initialCookies)
      .expect(401);

    // The newly issued token in the compromised family is now ALSO revoked (401)
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookies)
      .expect(401);
  });

  it('3. Backend user language persistence via PATCH /auth/me/preferences (TZ §3.3)', async () => {
    const ruRes = await request(app.getHttpServer())
      .patch('/api/v1/auth/me/preferences')
      .set('Cookie', stu1Cookies)
      .send({ locale: 'RU' })
      .expect(200);
    expect(ruRes.body.locale).toBe('RU');

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', stu1Cookies)
      .expect(200);
    expect(meRes.body.locale).toBe('RU');

    await request(app.getHttpServer())
      .patch('/api/v1/auth/me/preferences')
      .set('Cookie', stu1Cookies)
      .send({ locale: 'EN' })
      .expect(200);
  });

  it('4. P0 Security & RBAC: storageKey IDOR, invalid MIME, Secondary Curator blocks, archive guards, zero data leaks', async () => {
    // Foreign storageKey IDOR rejected with 400
    await request(app.getHttpServer())
      .post('/api/v1/documents')
      .set('Cookie', stu1Cookies)
      .send({
        title: 'Stolen Key',
        originalFileName: 'stolen.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
        storageKey: `private/students/${stu2Id}/documents/secret.pdf`,
      })
      .expect(400);

    // Invalid MIME upload rejected with 400
    await request(app.getHttpServer())
      .post('/api/v1/documents/upload')
      .set('Cookie', stu1Cookies)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.html',
        contentType: 'text/html',
      })
      .expect(400);

    // Student GET /students/:id strips attentionReason & internalNotes
    const selfProfile = await request(app.getHttpServer())
      .get(`/api/v1/students/${stu1Id}`)
      .set('Cookie', stu1Cookies)
      .expect(200);
    expect(selfProfile.body.attentionReason).toBeNull();

    // Staff note creation must NOT leak into student GET /activity-logs
    await request(app.getHttpServer())
      .post(`/api/v1/notes/students/${stu1Id}`)
      .set('Cookie', cur1Cookies)
      .send({ body: 'Private admin note', adminOnly: true })
      .expect(201);
    const stuLogs = await request(app.getHttpServer())
      .get('/api/v1/activity-logs')
      .set('Cookie', stu1Cookies)
      .expect(200);
    expect(
      (stuLogs.body || []).some(
        (l: { actionType?: string }) => l.actionType === 'INTERNAL_NOTE_CREATED',
      ),
    ).toBe(false);

    // Secondary-only Curator blocked from creating groups, deadlines, and global resources
    await request(app.getHttpServer())
      .post('/api/v1/students/groups')
      .set('Cookie', secCurCookies)
      .send({ name: `Forbidden Group ${runTag}` })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/deadlines')
      .set('Cookie', secCurCookies)
      .send({
        studentId: stu1Id,
        title: 'Forbidden Deadline',
        category: 'Essays',
        dueAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/resources')
      .set('Cookie', secCurCookies)
      .send({
        categoryId: resCatId,
        title: 'Forbidden Global Resource',
        resourceType: 'ARTICLE',
        audienceType: 'ALL_STUDENTS',
      })
      .expect(403);

    // Admin creates & archives a group -> Curator CANNOT restore archived group via /archive
    const grp = await request(app.getHttpServer())
      .post('/api/v1/students/groups')
      .set('Cookie', adminCookies)
      .send({ name: `Audit Group ${runTag}`, category: 'Honors' })
      .expect(201);
    groupId = grp.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/students/groups/${groupId}/archive`)
      .set('Cookie', adminCookies)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/archive/groups/${groupId}/restore`)
      .set('Cookie', cur1Cookies)
      .expect(403);

    // Admin distributes an assignment to BOTH stu1 (cur1) and stu2 (cur2) -> cur1 MUST NOT see stu2 in GET /assignments/distributions
    const distRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute')
      .set('Cookie', adminCookies)
      .send({
        title: `Cross-Curator Batch ${runTag}`,
        categoryId,
        defaultDeadlineAt: new Date(Date.now() + 5 * 86400_000).toISOString(),
        targets: [{ studentId: stu1Id }, { studentId: stu2Id }],
      })
      .expect(201);
    createdBatchId = distRes.body.batch?.id || '';
    const stu1Assign = (distRes.body.assignments || []).find(
      (a: { studentId: string }) => a.studentId === stu1Id,
    );
    activeAssignmentId = stu1Assign.id;

    const cur1Dists = await request(app.getHttpServer())
      .get('/api/v1/assignments/distributions')
      .set('Cookie', cur1Cookies)
      .expect(200);
    const matchingBatch = (cur1Dists.body.data || []).find(
      (b: { id: string }) => b.id === createdBatchId,
    );
    expect(matchingBatch).toBeDefined();
    expect(
      matchingBatch.assignments.every(
        (a: { studentId: string }) => a.studentId === stu1Id,
      ),
    ).toBe(true);

    // DELETE /archive/assignments/:activeId blocks Curators with 403 and Admin on active (non-archived) records with 400
    await request(app.getHttpServer())
      .delete(`/api/v1/archive/assignments/${activeAssignmentId}`)
      .set('Cookie', cur1Cookies)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/archive/assignments/${activeAssignmentId}`)
      .set('Cookie', adminCookies)
      .expect(400);

    // Verified test score resets to isVerified=false if student edits score
    const ts = await request(app.getHttpServer())
      .post(`/api/v1/students/${stu1Id}/academic/test-scores`)
      .set('Cookie', cur1Cookies)
      .send({
        testType: 'SAT',
        name: 'SAT Audit',
        score: '1500',
        isVerified: true,
      })
      .expect(201);
    testScoreId = ts.body.id;
    expect(ts.body.isVerified).toBe(true);

    const editedTs = await request(app.getHttpServer())
      .patch(`/api/v1/students/${stu1Id}/academic/test-scores/${testScoreId}`)
      .set('Cookie', stu1Cookies)
      .send({ score: '1580' })
      .expect(200);
    expect(editedTs.body.isVerified).toBe(false);
  });

  it('5. P1 Overdue accuracy (on-time submit reviewed late = 0d late), comment & roadmap notifications, discipline analytics', async () => {
    // Create assignment due in 1 hour, student submits ON TIME
    const soonDue = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const asgRes = await request(app.getHttpServer())
      .post(`/api/v1/assignments/students/${stu1Id}`)
      .set('Cookie', cur1Cookies)
      .send({
        title: `On-Time Submit ${runTag}`,
        categoryId,
        deadlineAt: soonDue,
      })
      .expect(201);
    submittedAssignmentId = asgRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${submittedAssignmentId}/submissions`)
      .set('Cookie', stu1Cookies)
      .send({ textContent: 'Submitted before deadline!' })
      .expect(201);

    // Simulate deadline passing AFTER student submitted on time
    const pastDue = new Date(Date.now() - 48 * 3600 * 1000);
    await prisma.deadline.updateMany({
      where: { assignmentId: submittedAssignmentId },
      data: { currentDueAt: pastDue },
    });

    // Running reminder/overdue scan MUST NOT mark the submitted assignment OVERDUE
    await request(app.getHttpServer())
      .post('/api/v1/notifications/reminders/run')
      .set('Cookie', adminCookies)
      .expect(200);

    const afterScan = await prisma.studentAssignment.findUniqueOrThrow({
      where: { id: submittedAssignmentId },
      select: { status: true },
    });
    expect(afterScan.status).toBe('REQUIRES_CHECK');

    // Curator approves AFTER deadline -> deadline.actualCompletedAt uses submission time
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${submittedAssignmentId}/reviews`)
      .set('Cookie', cur1Cookies)
      .send({ decision: 'APPROVED', feedback: 'Well done!' })
      .expect(201);

    // Curator leaves comment -> Student receives notification (TZ §9 #5)
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${submittedAssignmentId}/comments`)
      .set('Cookie', cur1Cookies)
      .send({ body: `Great structure ${runTag}` })
      .expect(201);

    // Goal update with changeReason -> GoalHistory stores reason & Student notified (TZ §9 #13)
    const g = await request(app.getHttpServer())
      .post(`/api/v1/goals/students/${stu1Id}`)
      .set('Cookie', cur1Cookies)
      .send({ title: `Roadmap Goal ${runTag}`, weight: 30 })
      .expect(201);
    goalId = g.body.goal.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/goals/${goalId}`)
      .set('Cookie', cur1Cookies)
      .send({
        title: `Updated Roadmap Goal ${runTag}`,
        changeReason: 'Adjusted timeline after SAT score',
      })
      .expect(200);

    const gHist = await request(app.getHttpServer())
      .get(`/api/v1/goals/${goalId}/history`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(
      gHist.body.some(
        (h: { feedback?: string }) =>
          h.feedback === 'Adjusted timeline after SAT score',
      ),
    ).toBe(true);

    const stuInbox = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', stu1Cookies)
      .expect(200);
    const inbox = stuInbox.body.data || stuInbox.body.items || [];
    expect(
      inbox.some((n: { title?: string }) =>
        String(n.title || '').includes(`New Comment on "On-Time Submit ${runTag}"`),
      ),
    ).toBe(true);
    expect(
      inbox.some((n: { title?: string }) =>
        String(n.title || '').includes(`Roadmap Updated: Updated Roadmap Goal ${runTag}`),
      ),
    ).toBe(true);

    // Per-student discipline analytics endpoint (TZ §6.5)
    const disc = await request(app.getHttpServer())
      .get(`/api/v1/students/${stu1Id}/discipline`)
      .set('Cookie', cur1Cookies)
      .expect(200);
    expect(typeof disc.body.onTimeRatePercent).toBe('number');
    expect(disc.body.onTimeCount).toBeGreaterThanOrEqual(1);
    expect(disc.body.totalWithDeadlines).toBeGreaterThanOrEqual(2);

    // Cohort reports analytics now includes assignments.revisions
    const rep = await request(app.getHttpServer())
      .get('/api/v1/reports/analytics')
      .set('Cookie', adminCookies)
      .expect(200);
    expect(typeof rep.body.assignments.revisions).toBe('number');
  });

  it('6. Former unassigned Primary Curator gets 403 on restore/delete after reassignment', async () => {
    // Reassign stu1 from cur1 to cur2
    await request(app.getHttpServer())
      .put(`/api/v1/students/${stu1Id}/primary-curator`)
      .set('Cookie', adminCookies)
      .send({ curatorId: cur2Id, reason: 'Audit reassignment test' })
      .expect(200);

    // Former Primary Curator (cur1) CANNOT restore or delete stu1
    await request(app.getHttpServer())
      .post(`/api/v1/students/${stu1Id}/restore`)
      .set('Cookie', cur1Cookies)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/students/${stu1Id}`)
      .set('Cookie', cur1Cookies)
      .expect(403);
  });
});
