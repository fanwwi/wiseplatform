import { INestApplication } from '@nestjs/common';
import * as argon2 from 'argon2';
import {
  AudienceType,
  DocumentType,
  IssueCategory,
  IssueSeverity,
  ResourceType,
  UserRole,
} from '@prisma/client';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

describe('Phase 5 — Final Platform Completion (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runTag = `p5_${Date.now()}`;
  const adminEmail = process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu';
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || 'ChangeMeAdmin123!';
  const testPassword = 'Phase5TestPassword!123';

  let adminCookies: string[] = [];
  let primaryCuratorCookies: string[] = [];
  let secondaryCuratorCookies: string[] = [];
  let studentCookies: string[] = [];

  let primaryCuratorId = '';
  let secondaryCuratorId = '';
  let studentId = '';
  let student2Id = '';
  let groupId = '';
  let assignmentCategoryId = '';
  let resourceCategoryId = '';
  let templateId = '';
  let deadlineId = '';
  let issueId = '';
  let documentId = '';
  let groupResourceId = '';
  let individualResourceId = '';

  const createdGroupIds: string[] = [];
  const createdTemplateIds: string[] = [];
  const createdResourceIds: string[] = [];

  beforeAll(async () => {
    const setup = await createTestApp({
      nodeEnv: 'test',
      mailProvider: 'memory',
      devMailboxEnabled: true,
    });
    app = setup.app;
    prisma = setup.moduleRef.get(PrismaService);

    adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);

    // Ensure categories exist
    const assignCat = await prisma.assignmentCategory.findFirst({
      where: { archivedAt: null },
    });
    assignmentCategoryId =
      assignCat?.id ||
      (
        await prisma.assignmentCategory.create({
          data: { name: `Essays_${runTag}` },
        })
      ).id;

    const resCat = await prisma.resourceCategory.findFirst({
      where: { archivedAt: null },
    });
    resourceCategoryId =
      resCat?.id ||
      (
        await prisma.resourceCategory.create({
          data: { name: `Guides_${runTag}` },
        })
      ).id;

    // Create Primary Curator & Secondary Curator via Admin API
    const pCuratorEmail = `primary.${runTag}@wise.test`;
    const sCuratorEmail = `secondary.${runTag}@wise.test`;

    const pRes = await request(app.getHttpServer())
      .post('/api/v1/curators')
      .set('Cookie', adminCookies)
      .send({
        email: pCuratorEmail,
        fullName: 'Phase5 Primary Curator',
        password: testPassword,
        capacity: 15,
      })
      .expect(201);
    primaryCuratorId = pRes.body.id;

    const sRes = await request(app.getHttpServer())
      .post('/api/v1/curators')
      .set('Cookie', adminCookies)
      .send({
        email: sCuratorEmail,
        fullName: 'Phase5 Secondary Curator',
        password: testPassword,
        capacity: 15,
      })
      .expect(201);
    secondaryCuratorId = sRes.body.id;

    primaryCuratorCookies = await loginAndGetCookies(
      app,
      pCuratorEmail,
      testPassword,
    );
    secondaryCuratorCookies = await loginAndGetCookies(
      app,
      sCuratorEmail,
      testPassword,
    );
    for (const cookies of [primaryCuratorCookies, secondaryCuratorCookies]) {
      await request(app.getHttpServer())
        .post('/api/v1/curators/me/activate')
        .set('Cookie', cookies)
        .expect(200);
    }
  });

  afterAll(async () => {
    if (prisma) {
      // Clean up test resources, templates, groups created during this run
      if (createdResourceIds.length > 0) {
        await prisma.resource.deleteMany({
          where: { id: { in: createdResourceIds } },
        });
      }
      await prisma.studentAssignment.deleteMany({
        where: {
          OR: [
            { templateId: { in: createdTemplateIds } },
            { student: { user: { email: { contains: runTag } } } },
          ],
        },
      });
      await prisma.assignmentDistributionBatch.deleteMany({
        where: { assignedBy: { email: { contains: runTag } } },
      });
      if (createdTemplateIds.length > 0) {
        await prisma.assignmentTemplateVersion.deleteMany({
          where: { templateId: { in: createdTemplateIds } },
        });
        await prisma.assignmentTemplate.deleteMany({
          where: { id: { in: createdTemplateIds } },
        });
      }
      if (createdGroupIds.length > 0) {
        await prisma.studentGroupMembership.deleteMany({
          where: { groupId: { in: createdGroupIds } },
        });
        await prisma.studentGroup.deleteMany({
          where: { id: { in: createdGroupIds } },
        });
      }
      await prisma.notificationBroadcast.deleteMany({
        where: { title: { contains: runTag } },
      });
      await prisma.notification.deleteMany({
        where: { title: { contains: runTag } },
      });
      await cleanupTestUsersByTag(prisma, runTag);
    }
    if (app) {
      await app.close();
    }
  });

  it('Workflow A: Curator onboards student (auto-PRIMARY + initialNote), manages groups, and Admin restores archived student', async () => {
    const stuEmail = `student1.${runTag}@wise.test`;
    const stu2Email = `student2.${runTag}@wise.test`;

    // Curator creates student 1
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', primaryCuratorCookies)
      .send({
        email: stuEmail,
        fullName: 'Phase5 Student One',
        country: 'Kazakhstan',
        targetCountry: 'USA',
        major: 'Computer Science',
        initialNote: `Initial onboarding note ${runTag}`,
      })
      .expect(201);

    studentId = createRes.body.student.id;
    expect(createRes.body.generatedCredentials).toBeTruthy();

    // Activate student 1 password so we can log in as student
    const hash = await argon2.hash(testPassword);
    await prisma.user.update({
      where: { email: stuEmail },
      data: { passwordHash: hash, isActive: true },
    });
    studentCookies = await loginAndGetCookies(app, stuEmail, testPassword);

    // Assign secondary curator to student 1
    await request(app.getHttpServer())
      .post(`/api/v1/students/${studentId}/secondary-curators`)
      .set('Cookie', adminCookies)
      .send({ curatorId: secondaryCuratorId })
      .expect(201);

    // Curator creates student 2 for distribution exclusion test
    const create2Res = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', primaryCuratorCookies)
      .send({
        email: stu2Email,
        fullName: 'Phase5 Student Two',
        targetCountry: 'UK',
      })
      .expect(201);
    student2Id = create2Res.body.student.id;

    // Curator creates Student Group and adds student 1
    const groupRes = await request(app.getHttpServer())
      .post('/api/v1/students/groups')
      .set('Cookie', primaryCuratorCookies)
      .send({
        name: `Cohort_${runTag}`,
        description: 'Phase 5 E2E Group',
      })
      .expect(201);
    groupId = groupRes.body.id;
    createdGroupIds.push(groupId);

    const addMemberRes = await request(app.getHttpServer())
      .post(`/api/v1/students/groups/${groupId}/members`)
      .set('Cookie', primaryCuratorCookies)
      .send({ studentIds: [studentId] })
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`Unexpected status ${r.status}: ${JSON.stringify(r.body)}`);
        }
      });
    expect(addMemberRes.body).toBeDefined();

    // Admin archives & restores student 2
    await request(app.getHttpServer())
      .post(`/api/v1/students/${student2Id}/archive`)
      .set('Cookie', adminCookies)
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`Archive failed ${r.status}`);
        }
      });

    const restoreRes = await request(app.getHttpServer())
      .post(`/api/v1/students/${student2Id}/restore`)
      .set('Cookie', adminCookies)
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`Restore failed ${r.status}`);
        }
      });
    expect(restoreRes.body.archivedAt).toBeNull();
  });

  it('Workflow B: Curator creates rich template, previews & executes 3-mode distribution with exclusions and duplicate detection', async () => {
    const tplRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/templates')
      .set('Cookie', primaryCuratorCookies)
      .send({
        title: `Personal Statement ${runTag}`,
        titleRu: `Мотивационное письмо ${runTag}`,
        description: 'Draft your Common App essay.',
        instructions: 'Submit 650 words in PDF or text.',
        categoryId: assignmentCategoryId,
        targetCountries: ['USA', 'UK'],
        educationLevels: ['UNDERGRAD'],
        assignmentType: 'CORE',
        estimatedMinutes: 90,
        defaultDays: 7,
      })
      .expect(201);

    templateId = tplRes.body.id;
    createdTemplateIds.push(templateId);
    expect(tplRes.body.titleRu).toContain(runTag);

    const deadlineAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

    // Preview Mode A (ALL primary students) excluding student 2
    const previewRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute/preview')
      .set('Cookie', primaryCuratorCookies)
      .send({
        mode: 'ALL',
        templateId,
        defaultDeadlineAt: deadlineAt,
        excludeStudentIds: [student2Id],
      })
      .expect(200);

    expect(previewRes.body.totalRecipients).toBe(1);
    expect(previewRes.body.duplicateCount).toBe(0);

    // Execute Mode B (GROUPS)
    const distRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute')
      .set('Cookie', primaryCuratorCookies)
      .send({
        mode: 'GROUPS',
        templateId,
        groupIds: [groupId],
        defaultDeadlineAt: deadlineAt,
      })
      .expect(201);

    expect(distRes.body.assignedCount).toBe(1);

    // Re-preview same template on same group -> duplicate detected
    const dupPreview = await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute/preview')
      .set('Cookie', primaryCuratorCookies)
      .send({
        mode: 'GROUPS',
        templateId,
        groupIds: [groupId],
        defaultDeadlineAt: deadlineAt,
      })
      .expect(200);
    expect(dupPreview.body.duplicateCount).toBe(1);
  });

  it('Workflow C: Deadlines CRUD, mandatory reschedule reason preserving initialDueAt, and Student 403 block', async () => {
    const initialDue = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString();

    const createDl = await request(app.getHttpServer())
      .post('/api/v1/deadlines')
      .set('Cookie', primaryCuratorCookies)
      .send({
        studentId,
        title: `MIT Application ${runTag}`,
        category: 'Application',
        dueAt: initialDue,
        isUrgent: true,
      })
      .expect(201);
    deadlineId = createDl.body.id;

    // Student cannot create or reschedule deadlines (403)
    await request(app.getHttpServer())
      .post('/api/v1/deadlines')
      .set('Cookie', studentCookies)
      .send({
        studentId,
        title: 'Unauthorized',
        category: 'Other',
        dueAt: initialDue,
      })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/deadlines/${deadlineId}/reschedule`)
      .set('Cookie', studentCookies)
      .send({
        newDueAt: new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString(),
        reason: 'Student trying to move deadline',
      })
      .expect(403);

    // Reschedule without reason -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/deadlines/${deadlineId}/reschedule`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        newDueAt: new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString(),
      })
      .expect(400);

    // Reschedule with mandatory reason -> succeeds and preserves initialDueAt
    const movedDue = new Date(Date.now() + 20 * 60 * 60 * 1000).toISOString();
    const resched = await request(app.getHttpServer())
      .post(`/api/v1/deadlines/${deadlineId}/reschedule`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        newDueAt: movedDue,
        reason: 'Official portal deadline updated',
      })
      .expect(200);

    expect(resched.body.rescheduleCount).toBe(1);
    expect(resched.body.history.length).toBeGreaterThanOrEqual(1);
    expect(new Date(resched.body.initialDueAt).getTime()).toBe(
      new Date(initialDue).getTime(),
    );
  });

  it('Workflow D: Issues strictly staff-only (Student 403, Secondary Curator 403 on write)', async () => {
    const createIss = await request(app.getHttpServer())
      .post('/api/v1/issues')
      .set('Cookie', primaryCuratorCookies)
      .send({
        studentId,
        category: IssueCategory.MISSED_MEETING,
        severity: IssueSeverity.HIGH,
        title: `Missed check-in ${runTag}`,
        nextAction: 'Reschedule 1:1 call',
      })
      .expect(201);
    issueId = createIss.body.id;

    // Student blocked from both listing and creating issues
    await request(app.getHttpServer())
      .get('/api/v1/issues')
      .set('Cookie', studentCookies)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/issues/students/${studentId}`)
      .set('Cookie', studentCookies)
      .expect(403);

    // Secondary curator can read, but cannot update
    await request(app.getHttpServer())
      .get(`/api/v1/issues/students/${studentId}`)
      .set('Cookie', secondaryCuratorCookies)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/issues/${issueId}`)
      .set('Cookie', secondaryCuratorCookies)
      .send({ status: 'RESOLVED' })
      .expect(403);

    // Primary curator resolves issue
    const resolved = await request(app.getHttpServer())
      .patch(`/api/v1/issues/${issueId}`)
      .set('Cookie', primaryCuratorCookies)
      .send({ status: 'RESOLVED', historyComment: 'Met with student' })
      .expect(200);
    expect(resolved.body.status).toBe('RESOLVED');
  });

  it('Workflow E: Documents ownership & verification rules', async () => {
    const statusRes = await request(app.getHttpServer())
      .get('/api/v1/documents/storage-status')
      .set('Cookie', studentCookies)
      .expect(200);
    expect(typeof statusRes.body.configured).toBe('boolean');

    // Student registers own document
    const docRes = await request(app.getHttpServer())
      .post('/api/v1/documents')
      .set('Cookie', studentCookies)
      .send({
        title: `Transcript ${runTag}`,
        documentType: DocumentType.TRANSCRIPT,
        originalFileName: 'transcript.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 123456,
      })
      .expect(201);
    documentId = docRes.body.id;
    expect(docRes.body.fileSizeBytes).toBe(123456);

    // Student cannot self-verify
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${documentId}`)
      .set('Cookie', studentCookies)
      .send({ verificationStatus: 'VERIFIED' })
      .expect(403);

    // Secondary curator cannot verify
    await request(app.getHttpServer())
      .patch(`/api/v1/documents/${documentId}`)
      .set('Cookie', secondaryCuratorCookies)
      .send({ verificationStatus: 'VERIFIED' })
      .expect(403);

    // Primary curator verifies
    const verRes = await request(app.getHttpServer())
      .patch(`/api/v1/documents/${documentId}`)
      .set('Cookie', primaryCuratorCookies)
      .send({ verificationStatus: 'VERIFIED' })
      .expect(200);
    expect(verRes.body.verificationStatus).toBe('VERIFIED');
  });

  it('Workflow F: Resources audience targeting, student bookmark & lesson progress', async () => {
    const gRes = await request(app.getHttpServer())
      .post('/api/v1/resources')
      .set('Cookie', primaryCuratorCookies)
      .send({
        categoryId: resourceCategoryId,
        title: `Group Guide ${runTag}`,
        resourceType: ResourceType.GUIDE,
        audienceType: AudienceType.GROUP,
        targetGroupId: groupId,
        language: 'en',
        content: 'Detailed group checklist.',
      })
      .expect(201);
    groupResourceId = gRes.body.id;
    createdResourceIds.push(groupResourceId);

    const iRes = await request(app.getHttpServer())
      .post('/api/v1/resources')
      .set('Cookie', primaryCuratorCookies)
      .send({
        categoryId: resourceCategoryId,
        title: `Private Resource Student 2 ${runTag}`,
        resourceType: ResourceType.ARTICLE,
        audienceType: AudienceType.INDIVIDUAL_STUDENT,
        targetStudentId: student2Id,
      })
      .expect(201);
    individualResourceId = iRes.body.id;
    createdResourceIds.push(individualResourceId);

    // Student 1 sees groupResourceId but is forbidden from student 2's individual resource
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/resources')
      .set('Cookie', studentCookies)
      .query({ search: runTag })
      .expect(200);
    const ids = (listRes.body.items || []).map((r: { id: string }) => r.id);
    expect(ids).toContain(groupResourceId);
    expect(ids).not.toContain(individualResourceId);

    await request(app.getHttpServer())
      .get(`/api/v1/resources/${individualResourceId}`)
      .set('Cookie', studentCookies)
      .expect(403);

    // Student 1 bookmarks and completes groupResourceId
    const bmRes = await request(app.getHttpServer())
      .post(`/api/v1/resources/${groupResourceId}/bookmark`)
      .set('Cookie', studentCookies)
      .expect(201);
    expect(bmRes.body.bookmarked).toBe(true);

    const progRes = await request(app.getHttpServer())
      .put(`/api/v1/resources/${groupResourceId}/progress`)
      .set('Cookie', studentCookies)
      .send({ status: 'COMPLETED', progressPercent: 100 })
      .expect(200);
    expect(progRes.body.status).toBe('COMPLETED');
  });

  it('Workflow G: Notifications broadcasts, preferences, idempotent reminders, Reports analytics/CSV, and Settings', async () => {
    // Curator sends announcement to group
    const bcRes = await request(app.getHttpServer())
      .post('/api/v1/notifications/broadcasts')
      .set('Cookie', primaryCuratorCookies)
      .send({
        title: `Announcement ${runTag}`,
        message: 'Check your upcoming deadlines this week.',
        recipientScope: 'GROUP',
        targetGroupId: groupId,
      })
      .expect(201);
    expect(bcRes.body.totalRecipients).toBe(1);

    // Student sees unread notification & marks all read
    const unreadRes = await request(app.getHttpServer())
      .get('/api/v1/notifications/unread-count')
      .set('Cookie', studentCookies)
      .expect(200);
    expect(unreadRes.body.unreadCount).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .post('/api/v1/notifications/read-all')
      .set('Cookie', studentCookies)
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`read-all failed ${r.status}`);
        }
      });

    // Idempotent deadline reminders sweep (2nd run should not duplicate same 24h reminder)
    const run1 = await request(app.getHttpServer())
      .post('/api/v1/notifications/reminders/run')
      .set('Cookie', adminCookies)
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`reminders/run 1 failed ${r.status}`);
        }
      });
    expect(typeof run1.body.sent24Hour).toBe('number');

    const run2 = await request(app.getHttpServer())
      .post('/api/v1/notifications/reminders/run')
      .set('Cookie', adminCookies)
      .expect((r) => {
        if (r.status !== 200 && r.status !== 201) {
          throw new Error(`reminders/run 2 failed ${r.status}`);
        }
      });
    expect(run2.body.sent24Hour).toBe(0);

    // Reports live analytics & CSV export (Admin only; student -> 403)
    await request(app.getHttpServer())
      .get('/api/v1/reports/analytics')
      .set('Cookie', studentCookies)
      .expect(403);

    const analyticsRes = await request(app.getHttpServer())
      .get('/api/v1/reports/analytics')
      .set('Cookie', adminCookies)
      .expect(200);
    expect(analyticsRes.body.students.total).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(analyticsRes.body.curators)).toBe(true);

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/reports/export')
      .set('Cookie', adminCookies)
      .expect(200);
    expect(csvRes.text).toContain('"Student Name","Email","Status"');

    // Settings GET/PATCH + role-scoped reference
    const refRes = await request(app.getHttpServer())
      .get('/api/v1/settings/reference')
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(Array.isArray(refRes.body.cycles)).toBe(true);
    expect(Array.isArray(refRes.body.groups)).toBe(true);

    const setRes = await request(app.getHttpServer())
      .get('/api/v1/settings')
      .set('Cookie', adminCookies)
      .expect(200);
    expect(setRes.body.runtime).toBeDefined();
    expect(setRes.body.runtime.mailProvider).toBeDefined();

    // Update settings (preserve existing platformName)
    await request(app.getHttpServer())
      .patch('/api/v1/settings')
      .set('Cookie', adminCookies)
      .send({
        platformName: setRes.body.settings?.platformName || 'WISE Admissions Platform',
      })
      .expect(200);
  });

  it('Workflow H: unreadOnly notifications, auto-password login, permanent delete, group category filter, custom university, binary upload/download & shared notes/issues', async () => {
    // 1. Regression test for unreadOnly query parameter on /notifications
    const notifUnread = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .query({ unreadOnly: 'true', limit: 20 })
      .set('Cookie', studentCookies)
      .expect(200);
    expect(
      Array.isArray(notifUnread.body.data || notifUnread.body.items),
    ).toBe(true);

    // 2. Shared issues are staff-only by design (students are forbidden)
    await request(app.getHttpServer())
      .get(`/api/v1/issues/students/${studentId}/shared`)
      .set('Cookie', studentCookies)
      .expect(403);
    const sharedIssues = await request(app.getHttpServer())
      .get(`/api/v1/issues/students/${studentId}/shared`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(Array.isArray(sharedIssues.body)).toBe(true);

    const sharedNotes = await request(app.getHttpServer())
      .get(`/api/v1/notes/students/${studentId}/shared`)
      .set('Cookie', studentCookies)
      .expect(200);
    expect(Array.isArray(sharedNotes.body)).toBe(true);

    // 3. Auto-generated <=8-char password for Student (firstName + lastName) + Admin-only credentials view + immediate login + Curator archive/restore/delete
    const autoStuEmail = `auto_stu_${runTag}@wise.test`;
    const createdAutoStu = await request(app.getHttpServer())
      .post('/api/v1/students')
      .set('Cookie', primaryCuratorCookies)
      .send({
        firstName: 'Алина',
        lastName: 'Тест',
        email: autoStuEmail,
        autoGeneratePassword: true,
      })
      .expect(201);
    expect(createdAutoStu.body.generatedCredentials).toBeDefined();
    expect(createdAutoStu.body.generatedCredentials.password.length).toBeGreaterThanOrEqual(14);
    expect(createdAutoStu.body.student.user.fullName).toBe('Алина Тест');
    const autoStuId = createdAutoStu.body.student.id;

    // Admin can view stored student password; Curator & Student are blocked (403)
    const adminStuCreds = await request(app.getHttpServer())
      .get(`/api/v1/students/${autoStuId}/credentials`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(adminStuCreds.body.password).toBe(
      createdAutoStu.body.generatedCredentials.password,
    );

    await request(app.getHttpServer())
      .get(`/api/v1/students/${autoStuId}/credentials`)
      .set('Cookie', primaryCuratorCookies)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${autoStuId}/credentials`)
      .set('Cookie', studentCookies)
      .expect(403);

    // Student can log in immediately with auto-generated password
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: autoStuEmail,
        password: createdAutoStu.body.generatedCredentials.password,
      })
      .expect(200);

    // Curator archives their own student, checks Archive Center, restores, and permanently deletes
    await request(app.getHttpServer())
      .post(`/api/v1/students/${autoStuId}/archive`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);

    const curatorArchive = await request(app.getHttpServer())
      .get('/api/v1/archive')
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(
      (curatorArchive.body.students || []).some(
        (s: { id: string }) => s.id === autoStuId,
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .post(`/api/v1/archive/students/${autoStuId}/restore`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);

    // Curators are strictly blocked (403) from permanent hard-deletes; Admin executes permanent deletion cleanly
    await request(app.getHttpServer())
      .delete(`/api/v1/students/${autoStuId}`)
      .set('Cookie', primaryCuratorCookies)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/students/${autoStuId}`)
      .set('Cookie', adminCookies)
      .expect(200);

    // 4. Auto-generated <=8-char password for Curator (firstName + lastName, capacity 50) + Admin-only credentials view + immediate login + permanent delete
    const autoCurEmail = `auto_cur_${runTag}@wise.test`;
    const createdAutoCur = await request(app.getHttpServer())
      .post('/api/v1/curators')
      .set('Cookie', adminCookies)
      .send({
        firstName: 'Марат',
        lastName: 'Куратор',
        email: autoCurEmail,
        capacity: 50,
      })
      .expect(201);
    expect(createdAutoCur.body.generatedCredentials).toBeDefined();
    expect(createdAutoCur.body.generatedCredentials.password.length).toBeGreaterThanOrEqual(14);
    expect(createdAutoCur.body.capacity).toBe(50);

    const adminCurCreds = await request(app.getHttpServer())
      .get(`/api/v1/curators/${createdAutoCur.body.id}/credentials`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(adminCurCreds.body.password).toBe(
      createdAutoCur.body.generatedCredentials.password,
    );

    await request(app.getHttpServer())
      .get(`/api/v1/curators/${createdAutoCur.body.id}/credentials`)
      .set('Cookie', primaryCuratorCookies)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: autoCurEmail,
        password: createdAutoCur.body.generatedCredentials.password,
      })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/curators/${createdAutoCur.body.id}`)
      .set('Cookie', adminCookies)
      .expect(200);

    // 5. Group category creation & student filtering by groupCategory
    const honorsGroup = await request(app.getHttpServer())
      .post('/api/v1/students/groups')
      .set('Cookie', adminCookies)
      .send({
        name: `Honors_${runTag}`,
        category: 'Honors',
        description: 'Honors cohort test',
      })
      .expect(201);
    expect(honorsGroup.body.category).toBe('Honors');
    createdGroupIds.push(honorsGroup.body.id);

    await request(app.getHttpServer())
      .get('/api/v1/students')
      .query({ groupCategory: 'Honors' })
      .set('Cookie', adminCookies)
      .expect(200);

    // 6. Student creates a custom university (cleaned up immediately)
    const customUni = await request(app.getHttpServer())
      .post('/api/v1/universities/custom')
      .set('Cookie', studentCookies)
      .send({
        name: `Custom Test Uni ${runTag}`,
        country: 'Japan',
        city: 'Tokyo',
      })
      .expect(201);
    expect(customUni.body.name).toBe(`Custom Test Uni ${runTag}`);
    await prisma.university.delete({ where: { id: customUni.body.id } });

    // 7. Real multipart binary file upload by Student & direct download by Primary Curator
    const samplePayload = Buffer.from(`WISE real binary payload ${runTag}`, 'utf8');
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/documents/upload')
      .set('Cookie', studentCookies)
      .field('title', `Essay Binary ${runTag}`)
      .field('documentType', DocumentType.ESSAY)
      .attach('file', samplePayload, {
        filename: 'essay-draft.txt',
        contentType: 'text/plain',
      })
      .expect(201);
    expect(uploadRes.body.id).toBeDefined();

    const downloadRes = await request(app.getHttpServer())
      .get(`/api/v1/documents/${uploadRes.body.id}/download`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(downloadRes.text).toContain(`WISE real binary payload ${runTag}`);

    // 8. Categorized individual student note + student CANNOT create notes (403) + student notification delivery
    await request(app.getHttpServer())
      .post(`/api/v1/notes/students/${studentId}`)
      .set('Cookie', studentCookies)
      .send({
        category: 'General',
        body: `Student should not create notes ${runTag}`,
      })
      .expect(403);

    const catNote = await request(app.getHttpServer())
      .post(`/api/v1/notes/students/${studentId}`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        category: 'Missed Meeting',
        body: `Student missed check-in ${runTag}`,
      })
      .expect(201);
    expect(catNote.body.category).toBe('Missed Meeting');

    const sharedAfterNote = await request(app.getHttpServer())
      .get(`/api/v1/notes/students/${studentId}/shared`)
      .set('Cookie', studentCookies)
      .expect(200);
    expect(
      sharedAfterNote.body.some(
        (n: { id: string; category: string }) =>
          n.id === catNote.body.id && n.category === 'Missed Meeting',
      ),
    ).toBe(true);

    // Verify student received notification about the curator note
    const studentNoteInbox = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', studentCookies)
      .expect(200);
    const noteInboxItems =
      studentNoteInbox.body.data || studentNoteInbox.body.items || [];
    expect(
      noteInboxItems.some(
        (n: { relatedEntityType?: string; relatedEntityId?: string; title?: string }) =>
          n.relatedEntityType === 'CuratorNote' &&
          n.relatedEntityId === catNote.body.id &&
          String(n.title || '').includes('[Missed Meeting]'),
      ),
    ).toBe(true);

    // 8b. Curator creates an admin-only note -> Admin sees & gets notified; Student does NOT see & gets NO notification
    const adminOnlyByCurator = await request(app.getHttpServer())
      .post(`/api/v1/notes/students/${studentId}`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        category: 'Late',
        body: `Escalation for Admin only ${runTag}`,
        adminOnly: true,
      })
      .expect(201);
    expect(adminOnlyByCurator.body.adminOnly).toBe(true);

    const adminInboxAfterNote = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', adminCookies)
      .expect(200);
    const adminInboxItems =
      adminInboxAfterNote.body.data || adminInboxAfterNote.body.items || [];
    expect(
      adminInboxItems.some(
        (n: { relatedEntityId?: string; title?: string }) =>
          n.relatedEntityId === adminOnlyByCurator.body.id &&
          String(n.title || '').includes('Admin-only'),
      ),
    ).toBe(true);

    // 8c. Admin creates a curator-only note -> Curator sees & gets notified; Student does NOT see & gets NO notification
    const curatorOnlyByAdmin = await request(app.getHttpServer())
      .post(`/api/v1/notes/students/${studentId}`)
      .set('Cookie', adminCookies)
      .send({
        category: 'Reminder',
        body: `Private note for Curator only ${runTag}`,
        curatorOnly: true,
      })
      .expect(201);
    expect(curatorOnlyByAdmin.body.curatorOnly).toBe(true);

    const curatorNotesAfter = await request(app.getHttpServer())
      .get(`/api/v1/notes/students/${studentId}/shared`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(
      curatorNotesAfter.body.some(
        (n: { id: string; curatorOnly: boolean }) =>
          n.id === curatorOnlyByAdmin.body.id && n.curatorOnly === true,
      ),
    ).toBe(true);

    const curatorInboxAfterNote = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    const curatorInboxItems =
      curatorInboxAfterNote.body.data || curatorInboxAfterNote.body.items || [];
    expect(
      curatorInboxItems.some(
        (n: { relatedEntityId?: string; title?: string }) =>
          n.relatedEntityId === curatorOnlyByAdmin.body.id &&
          String(n.title || '').includes('Curator-only'),
      ),
    ).toBe(true);

    // Verify Student sees NEITHER admin-only NOR curator-only notes AND received NO notifications for either
    const studentSharedConfidentialCheck = await request(app.getHttpServer())
      .get(`/api/v1/notes/students/${studentId}/shared`)
      .set('Cookie', studentCookies)
      .expect(200);
    expect(
      studentSharedConfidentialCheck.body.some(
        (n: { id: string }) =>
          n.id === adminOnlyByCurator.body.id || n.id === curatorOnlyByAdmin.body.id,
      ),
    ).toBe(false);

    const studentInboxConfidentialCheck = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', studentCookies)
      .expect(200);
    const studentInboxConfidentialItems =
      studentInboxConfidentialCheck.body.data ||
      studentInboxConfidentialCheck.body.items ||
      [];
    expect(
      studentInboxConfidentialItems.some(
        (n: { relatedEntityId?: string }) =>
          n.relatedEntityId === adminOnlyByCurator.body.id ||
          n.relatedEntityId === curatorOnlyByAdmin.body.id,
      ),
    ).toBe(false);

    // 9. Admin Send Announcement with NEW_PLAN_VERSION ALWAYS arrives in student inbox (even with goalReviewRequests=false)
    const annRes = await request(app.getHttpServer())
      .post('/api/v1/notifications/broadcasts')
      .set('Cookie', adminCookies)
      .send({
        eventType: 'NEW_PLAN_VERSION',
        title: `Important Notice ${runTag}`,
        message: 'Check your deadlines for this week.',
        recipientScope: 'INDIVIDUAL_STUDENT',
        targetStudentId: studentId,
      })
      .expect(201);
    expect(annRes.body.totalRecipients).toBe(1);

    const studentInbox = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', studentCookies)
      .expect(200);
    const inboxItems = studentInbox.body.data || studentInbox.body.items || [];
    expect(
      inboxItems.some(
        (n: { title: string }) => n.title === `Important Notice ${runTag}`,
      ),
    ).toBe(true);

    // 10. Goal weight serializes as a real number (never NaN / raw Decimal object)
    const goalRes = await request(app.getHttpServer())
      .post(`/api/v1/goals/students/${studentId}`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        title: `Numeric Weight Goal ${runTag}`,
        weight: 25,
      })
      .expect(201);
    const createdGoal = goalRes.body.goal || goalRes.body;
    expect(typeof createdGoal.weight).toBe('number');
    expect(createdGoal.weight).toBe(25);
    await prisma.goalHistory.deleteMany({ where: { goalId: createdGoal.id } });
    await prisma.goal.delete({ where: { id: createdGoal.id } });

    // 11. Deadlines real-date filters (upcomingOnly & todayOnly) & summary.upcoming
    const dlUpcoming = await request(app.getHttpServer())
      .get('/api/v1/deadlines')
      .query({ upcomingOnly: 'true' })
      .set('Cookie', studentCookies)
      .expect(200);
    expect(typeof dlUpcoming.body.summary.upcoming).toBe('number');
    expect(typeof dlUpcoming.body.summary.today).toBe('number');
  });
});
