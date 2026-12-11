import { INestApplication } from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  DocumentType,
  PriorityLevel,
  ReviewDecision,
  UserRole,
} from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

describe('WISE Phase 4.1 — Assignments, Submissions, Reviews & RBAC (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const tag = `p41_${Date.now()}`;
  const adminEmail = (
    process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu'
  ).toLowerCase();
  const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';

  const testPassword = 'Phase41User!2026';

  let adminCookies: string[] = [];
  let primaryCuratorCookies: string[] = [];
  let secondaryCuratorCookies: string[] = [];
  let unassignedCuratorCookies: string[] = [];
  let studentACookies: string[] = [];
  let studentBCookies: string[] = [];

  let studentAId = '';
  let studentBId = '';
  let studentADocId = '';
  let studentBDocId = '';
  let createdCategoryId = '';
  let createdTemplateId = '';
  let duplicatedTemplateId = '';
  let distributedBatchIds: string[] = [];

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    prisma = app.get(PrismaService);

    adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);

    const passwordHash = await argon2.hash(testPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const createCurator = async (prefix: string, name: string) => {
      const u = await prisma.user.create({
        data: {
          email: `${prefix}.${tag}@wise.test`,
          passwordHash,
          role: UserRole.CURATOR,
          fullName: name,
          initials: 'CR',
          isActive: true,
          curatorProfile: {
            create: {
              capacity: 10,
              specialization: 'Admissions',
              status: 'ACTIVE',
            },
          },
        },
        include: { curatorProfile: true },
      });
      return {
        userId: u.id,
        curatorId: u.curatorProfile!.id,
        email: u.email,
      };
    };

    const createStudent = async (prefix: string, name: string) => {
      const u = await prisma.user.create({
        data: {
          email: `${prefix}.${tag}@student.wise.test`,
          passwordHash,
          role: UserRole.STUDENT,
          fullName: name,
          initials: 'ST',
          isActive: true,
          studentProfile: {
            create: {
              country: 'Kyrgyzstan',
              targetCountry: 'USA',
              major: 'Computer Science',
            },
          },
        },
        include: { studentProfile: true },
      });
      return {
        userId: u.id,
        studentId: u.studentProfile!.id,
        email: u.email,
      };
    };

    const primaryCur = await createCurator('cur_primary', 'Primary Curator P41');
    const secondaryCur = await createCurator('cur_secondary', 'Secondary Curator P41');
    const unassignedCur = await createCurator('cur_unassigned', 'Unassigned Curator P41');
    const stuA = await createStudent('stu_a', 'Student Alpha P41');
    const stuB = await createStudent('stu_b', 'Student Beta P41');

    studentAId = stuA.studentId;
    studentBId = stuB.studentId;

    // Assign Primary & Secondary Curators to Student A; leave Student B unassigned to Primary Curator
    await prisma.curatorStudentAssignment.createMany({
      data: [
        {
          curatorId: primaryCur.curatorId,
          studentId: studentAId,
          assignmentRole: CuratorAssignmentRole.PRIMARY,
          isActive: true,
        },
        {
          curatorId: secondaryCur.curatorId,
          studentId: studentAId,
          assignmentRole: CuratorAssignmentRole.SECONDARY,
          isActive: true,
        },
      ],
    });

    // Create sample Document records for Student A and Student B to test ownership-verified attachments
    const docA = await prisma.document.create({
      data: {
        studentId: studentAId,
        uploadedById: stuA.userId,
        title: `Essay Draft Doc ${tag}`,
        documentType: DocumentType.ESSAY,
        originalFileName: 'personal-statement-v1.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(12345),
        storageKey: `students/${studentAId}/documents/${tag}-a.pdf`,
      },
    });
    studentADocId = docA.id;

    const docB = await prisma.document.create({
      data: {
        studentId: studentBId,
        uploadedById: stuB.userId,
        title: `Beta Private Doc ${tag}`,
        documentType: DocumentType.ESSAY,
        originalFileName: 'beta-secret.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(5432),
        storageKey: `students/${studentBId}/documents/${tag}-b.pdf`,
      },
    });
    studentBDocId = docB.id;

    primaryCuratorCookies = await loginAndGetCookies(app, primaryCur.email, testPassword);
    secondaryCuratorCookies = await loginAndGetCookies(app, secondaryCur.email, testPassword);
    unassignedCuratorCookies = await loginAndGetCookies(app, unassignedCur.email, testPassword);
    studentACookies = await loginAndGetCookies(app, stuA.email, testPassword);
    studentBCookies = await loginAndGetCookies(app, stuB.email, testPassword);
  }, 30000);

  afterAll(async () => {
    if (prisma) {
      await cleanupTestUsersByTag(prisma, tag);
      if (distributedBatchIds.length > 0) {
        await prisma.assignmentDistributionBatch.deleteMany({
          where: { id: { in: distributedBatchIds } },
        });
      }
      const templateIds = [createdTemplateId, duplicatedTemplateId].filter(Boolean);
      if (templateIds.length > 0) {
        await prisma.assignmentTemplateVersion.deleteMany({
          where: { templateId: { in: templateIds } },
        });
        await prisma.assignmentTemplate.deleteMany({
          where: { id: { in: templateIds } },
        });
      }
      if (createdCategoryId) {
        await prisma.assignmentCategory.deleteMany({
          where: { id: createdCategoryId },
        });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthorized requests across assignment & submission endpoints (401)', async () => {
    await request(app.getHttpServer()).get('/api/v1/assignments').expect(401);
    await request(app.getHttpServer()).get('/api/v1/assignments/templates').expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute')
      .send({ title: 'Unauth' })
      .expect(401);
  });

  it('supports Admin category CRUD, versioned templates, duplicate, archive & restore (with Curator/Student RBAC)', async () => {
    // Non-admin cannot create category or template
    // Students cannot create categories (Admin & Curator only per controller policy)
    await request(app.getHttpServer())
      .post('/api/v1/assignments/categories')
      .set('Cookie', studentACookies)
      .send({ name: `Cat Forbidden ${tag}` })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/assignments/templates')
      .set('Cookie', studentACookies)
      .send({ title: `Tpl Forbidden ${tag}` })
      .expect(403);

    // Admin creates category
    const catRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/categories')
      .set('Cookie', adminCookies)
      .send({ name: `P41 Essays ${tag}` })
      .expect(201);
    createdCategoryId = catRes.body.id;

    // Duplicate category rejected with 409
    await request(app.getHttpServer())
      .post('/api/v1/assignments/categories')
      .set('Cookie', adminCookies)
      .send({ name: `p41 essays ${tag}` })
      .expect(409);

    // Admin creates template (v1)
    const tplRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/templates')
      .set('Cookie', adminCookies)
      .send({
        title: `Personal Statement v1 ${tag}`,
        description: 'Write 650 words',
        categoryId: createdCategoryId,
        priority: PriorityLevel.HIGH,
        defaultDays: 10,
      })
      .expect(201);
    createdTemplateId = tplRes.body.id;
    expect(tplRes.body.currentVersion).toBe(1);

    // Admin updates template -> increments currentVersion to 2 and appends immutable version snapshot
    const tplUpdated = await request(app.getHttpServer())
      .patch(`/api/v1/assignments/templates/${createdTemplateId}`)
      .set('Cookie', adminCookies)
      .send({
        title: `Personal Statement v2 ${tag}`,
        defaultDays: 14,
      })
      .expect(200);
    expect(tplUpdated.body.currentVersion).toBe(2);

    const tplDetail = await request(app.getHttpServer())
      .get(`/api/v1/assignments/templates/${createdTemplateId}`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(tplDetail.body.versions.length).toBe(2);

    // Duplicate, archive & restore template
    const dupRes = await request(app.getHttpServer())
      .post(`/api/v1/assignments/templates/${createdTemplateId}/duplicate`)
      .set('Cookie', adminCookies)
      .expect(201);
    duplicatedTemplateId = dupRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/templates/${duplicatedTemplateId}/archive`)
      .set('Cookie', adminCookies)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/templates/${duplicatedTemplateId}/restore`)
      .set('Cookie', adminCookies)
      .expect(200);
  });

  it('distributes assignments to multiple students, isolates template edits, syncs deadline reschedules & enforces full submission/review/resubmission lifecycle', async () => {
    const dueA = new Date(Date.now() + 7 * 86400000).toISOString();
    const dueB = new Date(Date.now() + 10 * 86400000).toISOString();

    // Admin distributes from template to BOTH Student A and Student B with custom per-student instructions
    const distRes = await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute')
      .set('Cookie', adminCookies)
      .send({
        templateId: createdTemplateId,
        targetLabel: `Cohort ${tag}`,
        allowResubmission: true,
        targets: [
          {
            studentId: studentAId,
            deadlineAt: dueA,
            personalInstruction: 'Focus on robotics research',
          },
          {
            studentId: studentBId,
            deadlineAt: dueB,
            personalInstruction: 'Focus on community impact',
          },
        ],
      })
      .expect(201);

    expect(distRes.body.assignedCount).toBe(2);
    distributedBatchIds.push(distRes.body.batch.id);

    const assignmentA = distRes.body.assignments.find(
      (a: { studentId: string }) => a.studentId === studentAId,
    );
    const assignmentB = distRes.body.assignments.find(
      (a: { studentId: string }) => a.studentId === studentBId,
    );
    expect(assignmentA).toBeDefined();
    expect(assignmentB).toBeDefined();
    expect(assignmentA.personalInstruction).toBe('Focus on robotics research');

    // Verify distribution history endpoint returns the batch
    const batchesRes = await request(app.getHttpServer())
      .get('/api/v1/assignments/distributions?page=1&limit=10')
      .set('Cookie', adminCookies)
      .expect(200);
    expect(
      batchesRes.body.data.some((b: { id: string }) => b.id === distRes.body.batch.id),
    ).toBe(true);

    // Updating the template afterward does NOT alter already distributed assignmentA
    await request(app.getHttpServer())
      .patch(`/api/v1/assignments/templates/${createdTemplateId}`)
      .set('Cookie', adminCookies)
      .send({ title: `Personal Statement v3 ${tag}` })
      .expect(200);

    const assignmentADetailBefore = await request(app.getHttpServer())
      .get(`/api/v1/assignments/${assignmentA.id}`)
      .set('Cookie', studentACookies)
      .expect(200);
    expect(assignmentADetailBefore.body.title).toBe(`Personal Statement v2 ${tag}`);

    // Student isolation: Student B CANNOT view, start, submit, or comment on Student A's assignment
    await request(app.getHttpServer())
      .get(`/api/v1/assignments/${assignmentA.id}`)
      .set('Cookie', studentBCookies)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/start`)
      .set('Cookie', studentBCookies)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', studentBCookies)
      .send({ textContent: 'Forged submission' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/comments`)
      .set('Cookie', studentBCookies)
      .send({ body: 'Unauthorized comment' })
      .expect(403);

    // Student A starts the assignment (ASSIGNED -> IN_PROGRESS)
    const startedRes = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/start`)
      .set('Cookie', studentACookies)
      .expect(200);
    expect(startedRes.body.status).toBe(AssignmentStatus.IN_PROGRESS);

    // Student A cannot attach Student B's Document ID (400)
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', studentACookies)
      .send({
        textContent: 'Attempt with stolen doc',
        documentIds: [studentBDocId],
      })
      .expect(400);

    // Admin & Curators cannot forge a student submission (403)
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', adminCookies)
      .send({ textContent: 'Admin submit' })
      .expect(403);

    // Student A submits Attempt #1 with text, structuredResponse, externalLink, and verified Document attachment
    const sub1Res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', studentACookies)
      .send({
        textContent: 'First draft of my personal statement.',
        externalLink: 'https://docs.google.com/document/d/draft-1',
        structuredResponse: { wordCount: 620, rubricChecked: true },
        documentIds: [studentADocId],
      })
      .expect(201);

    expect(sub1Res.body.submission.attemptNumber).toBe(1);
    expect(sub1Res.body.submission.structuredResponse).toEqual({
      wordCount: 620,
      rubricChecked: true,
    });
    expect(sub1Res.body.submission.attachments.length).toBe(1);
    expect(sub1Res.body.submission.attachments[0].documentId).toBe(studentADocId);
    expect(sub1Res.body.assignmentStatus).toBe(AssignmentStatus.REQUIRES_CHECK);

    // Student A cannot review their own assignment (403)
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/reviews`)
      .set('Cookie', studentACookies)
      .send({ decision: ReviewDecision.APPROVED, feedback: 'Self approve' })
      .expect(403);

    // SECONDARY Curator: CAN read assignment, submissions, reviews, history (200), but CANNOT edit, review, comment, or archive (403)
    const secReadRes = await request(app.getHttpServer())
      .get(`/api/v1/assignments/${assignmentA.id}`)
      .set('Cookie', secondaryCuratorCookies)
      .expect(200);
    expect(secReadRes.body.assignmentRole).toBe(CuratorAssignmentRole.SECONDARY);

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/reviews`)
      .set('Cookie', secondaryCuratorCookies)
      .send({ decision: ReviewDecision.APPROVED, feedback: 'Secondary forbidden' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/comments`)
      .set('Cookie', secondaryCuratorCookies)
      .send({ body: 'Secondary comment forbidden' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/assignments/${assignmentA.id}`)
      .set('Cookie', secondaryCuratorCookies)
      .send({ title: 'Secondary edit forbidden' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/archive`)
      .set('Cookie', secondaryCuratorCookies)
      .expect(403);

    // Unassigned Curator gets 403 on read & review
    await request(app.getHttpServer())
      .get(`/api/v1/assignments/${assignmentA.id}`)
      .set('Cookie', unassignedCuratorCookies)
      .expect(403);

    // PRIMARY Curator marks UNDER_REVIEW, then requests REVISION_REQUIRED
    const rev1Res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/reviews`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        decision: ReviewDecision.UNDER_REVIEW,
        feedback: 'Starting review now.',
      })
      .expect(201);
    expect(rev1Res.body.assignment.status).toBe(AssignmentStatus.UNDER_REVIEW);

    const rev2Res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/reviews`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        decision: ReviewDecision.REVISION_REQUIRED,
        feedback: 'Please expand paragraph 2 with concrete metrics.',
      })
      .expect(201);
    expect(rev2Res.body.assignment.status).toBe(AssignmentStatus.REVISION_REQUIRED);
    expect(rev2Res.body.assignment.revisionCount).toBe(1);

    // Student A posts a comment & resubmits Attempt #2 (preserving Attempt #1 untouched!)
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/comments`)
      .set('Cookie', studentACookies)
      .send({ body: 'Added concrete metrics to paragraph 2!' })
      .expect(201);

    const sub2Res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', studentACookies)
      .send({
        textContent: 'Revised draft v2 with robotics competition metrics.',
        structuredResponse: { wordCount: 645, rubricChecked: true },
      })
      .expect(201);
    expect(sub2Res.body.submission.attemptNumber).toBe(2);

    // Verify BOTH attempts are preserved in DB
    const attemptsRes = await request(app.getHttpServer())
      .get(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(attemptsRes.body.length).toBe(2);
    expect(attemptsRes.body[0].attemptNumber).toBe(2);
    expect(attemptsRes.body[1].attemptNumber).toBe(1);
    expect(attemptsRes.body[1].textContent).toBe('First draft of my personal statement.');

    // PRIMARY Curator reschedules deadline -> verify rescheduleCount & DeadlineHistory
    const newDue = new Date(Date.now() + 14 * 86400000).toISOString();
    const editRes = await request(app.getHttpServer())
      .patch(`/api/v1/assignments/${assignmentA.id}`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        currentDeadlineAt: newDue,
        rescheduleReason: 'Extended for final polish',
      })
      .expect(200);
    expect(editRes.body.rescheduleCount).toBe(1);
    expect(editRes.body.deadlineHistory.length).toBe(1);

    // PRIMARY Curator approves Attempt #2
    const rev3Res = await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/reviews`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        decision: ReviewDecision.APPROVED,
        feedback: 'Outstanding final draft!',
      })
      .expect(201);
    expect(rev3Res.body.assignment.status).toBe(AssignmentStatus.APPROVED);
    expect(rev3Res.body.assignment.reviews.length).toBe(3);
    expect(rev3Res.body.assignment.reviews[0].reviewer.fullName).toBe(
      'Primary Curator P41',
    );
    expect(rev3Res.body.assignment.deadlineRecord.isCompleted).toBe(true);

    // Approved assignment blocks further resubmission (409)
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${assignmentA.id}/submissions`)
      .set('Cookie', studentACookies)
      .send({ textContent: 'Attempt after approval' })
      .expect(409);

    // History endpoint returns audit logs + deadlineHistory + submissions + reviews
    const histRes = await request(app.getHttpServer())
      .get(`/api/v1/assignments/${assignmentA.id}/history`)
      .set('Cookie', studentACookies)
      .expect(200);
    expect(histRes.body.deadlineHistory.length).toBe(1);
    expect(histRes.body.submissions.length).toBe(2);
    expect(histRes.body.reviews.length).toBe(3);
    expect(histRes.body.activityLogs.length).toBeGreaterThanOrEqual(4);
  });

  it('enforces Curator distribution scoping and single-attempt allowResubmission=false lock', async () => {
    // PRIMARY Curator CANNOT distribute to unassigned Student B (403)
    await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute')
      .set('Cookie', primaryCuratorCookies)
      .send({
        title: `Forbidden Curator Bulk ${tag}`,
        studentIds: [studentAId, studentBId],
      })
      .expect(403);

    // SECONDARY Curator CANNOT distribute to Student A (403)
    await request(app.getHttpServer())
      .post('/api/v1/assignments/distribute')
      .set('Cookie', secondaryCuratorCookies)
      .send({
        title: `Forbidden Secondary Bulk ${tag}`,
        studentIds: [studentAId],
      })
      .expect(403);

    // PRIMARY Curator creates single-attempt assignment (allowResubmission=false) for Student A
    const singleRes = await request(app.getHttpServer())
      .post(`/api/v1/assignments/students/${studentAId}`)
      .set('Cookie', primaryCuratorCookies)
      .send({
        title: `Timed Diagnostic Quiz ${tag}`,
        deadlineAt: new Date(Date.now() + 5 * 86400000).toISOString(),
        allowResubmission: false,
      })
      .expect(201);

    // Attempt #1 succeeds
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${singleRes.body.id}/submissions`)
      .set('Cookie', studentACookies)
      .send({ textContent: 'Final quiz answers' })
      .expect(201);

    // Attempt #2 blocked with 403 because allowResubmission is false
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${singleRes.body.id}/submissions`)
      .set('Cookie', studentACookies)
      .send({ textContent: 'Second attempt' })
      .expect(403);

    // Role-scoped GET /assignments returns ONLY assigned student rows for curators
    const curListRes = await request(app.getHttpServer())
      .get('/api/v1/assignments?page=1&limit=50')
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
    expect(
      curListRes.body.data.every(
        (row: { studentId: string }) => row.studentId === studentAId,
      ),
    ).toBe(true);
    expect(curListRes.body.summary).toBeDefined();

    // Archive & restore workflow for PRIMARY Curator
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${singleRes.body.id}/archive`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);

    // Non-admin cannot read archived assignment (404)
    await request(app.getHttpServer())
      .get(`/api/v1/assignments/${singleRes.body.id}`)
      .set('Cookie', studentACookies)
      .expect(404);

    // Restore works for PRIMARY Curator
    await request(app.getHttpServer())
      .post(`/api/v1/assignments/${singleRes.body.id}/restore`)
      .set('Cookie', primaryCuratorCookies)
      .expect(200);
  });
});
