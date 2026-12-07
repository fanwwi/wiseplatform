import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { TestingModule } from '@nestjs/testing';
import {
  ApplicationRequirementType,
  ApplicationStatus,
  ApplicationType,
  DocumentType,
  GoalStage,
  GoalStatus,
  PriorityLevel,
  RequirementReviewStatus,
  RequirementStatus,
  StudentActivityCategory,
  TestType,
  VerificationStatus,
} from '@prisma/client';
import request from 'supertest';
import { InMemoryMailProvider } from '../src/mail/memory-mail.provider';
import { AUTH_COOKIE_NAMES } from '../src/modules/auth/auth.constants';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

function extractToken(text: string): string {
  const m = text.match(/[?&]token=([A-Za-z0-9_-]+)/);
  if (!m) throw new Error('Invitation token not found in email');
  return decodeURIComponent(m[1]);
}

describe('WISE Phase 3 — Academic Profiles, Goals, Universities, Applications & OpenAPI (E2E)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let mailProvider: InMemoryMailProvider;

  let adminCookies: string[];
  let primaryCuratorCookies: string[];
  let secondaryCuratorCookies: string[];
  let unassignedCuratorCookies: string[];
  let studentACookies: string[];
  let studentBCookies: string[];

  let primaryCuratorId: string;
  let secondaryCuratorId: string;
  let unassignedCuratorId: string;
  let studentAId: string;
  let studentAUserId: string;
  let studentBId: string;
  let studentADocId: string;

  const tag = Date.now().toString(36);

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    moduleRef = setup.moduleRef;
    prisma = moduleRef.get(PrismaService);
    mailProvider = moduleRef.get(InMemoryMailProvider);

    const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';
    adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);

    const createCurator = async (name: string) => {
      const email = `p3-${name}-${tag}@wise.edu`;
      const password = 'CuratorPass123!';
      const res = await request(app.getHttpServer())
        .post('/api/v1/curators')
        .set('Cookie', adminCookies)
        .send({ email, password, fullName: `P3 ${name}`, capacity: 10 })
        .expect(201);
      const cookies = await loginAndGetCookies(app, email, password);
      return { id: res.body.id as string, cookies };
    };

    const pCur = await createCurator('primary');
    const sCur = await createCurator('secondary');
    const uCur = await createCurator('unassigned');
    primaryCuratorId = pCur.id;
    primaryCuratorCookies = pCur.cookies;
    secondaryCuratorId = sCur.id;
    secondaryCuratorCookies = sCur.cookies;
    unassignedCuratorId = uCur.id;
    unassignedCuratorCookies = uCur.cookies;

    const createAndActivateStudent = async (name: string, curatorId: string) => {
      mailProvider.clear();
      const email = `p3-${name}-${tag}@student.wise.edu`;
      const password = 'StudentPass123!';
      const res = await request(app.getHttpServer())
        .post('/api/v1/students')
        .set('Cookie', adminCookies)
        .send({
          email,
          fullName: `P3 ${name}`,
          primaryCuratorId: curatorId,
          sendInvitation: true,
        })
        .expect(201);
      const token = extractToken(mailProvider.getLastEmailTo(email)!.text);
      await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token, password })
        .expect(200);
      const cookies = await loginAndGetCookies(app, email, password);
      return {
        id: res.body.student.id as string,
        userId: res.body.student.user.id as string,
        cookies,
      };
    };

    const stuA = await createAndActivateStudent('student-a', primaryCuratorId);
    const stuB = await createAndActivateStudent('student-b', unassignedCuratorId);
    studentAId = stuA.id;
    studentAUserId = stuA.userId;
    studentACookies = stuA.cookies;
    studentBId = stuB.id;
    studentBCookies = stuB.cookies;

    await request(app.getHttpServer())
      .post(`/api/v1/students/${studentAId}/secondary-curators`)
      .set('Cookie', adminCookies)
      .send({ curatorId: secondaryCuratorId })
      .expect(201);

    const doc = await prisma.document.create({
      data: {
        studentId: studentAId,
        uploadedById: studentAUserId,
        title: 'Transcript Grade 11.pdf',
        documentType: DocumentType.TRANSCRIPT,
        originalFileName: 'transcript-g11.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(52400),
        storageProvider: 's3',
        storageKey: `private/students/${studentAId}/documents/transcript-${tag}.pdf`,
      },
    });
    studentADocId = doc.id;
  });

  afterAll(async () => {
    if (prisma) {
      await cleanupTestUsersByTag(prisma, tag);
      await prisma.universityProgram.deleteMany({
        where: { university: { name: { contains: tag } } },
      });
      await prisma.university.deleteMany({
        where: { name: { contains: tag } },
      });
      await prisma.admissionCycle.deleteMany({
        where: { name: { contains: tag } },
      });
    }
    if (app) await app.close();
  });

  describe('PART 1 — Academic Profile CRUD, Record History & Permissions', () => {
    let schoolId: string;
    let recordId: string;
    let testScoreId: string;
    let activityId: string;

    it('Student A updates own academic profile, manages school history, records (with history preservation), test scores, and activities', async () => {
      // Update base academic profile
      const profRes = await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentAId}/academic`)
        .set('Cookie', studentACookies)
        .send({
          gpa: '3.96 / 4.0',
          gradingScale: '4.0 Unweighted Scale',
          satScore: '1530',
          actScore: '35',
          ieltsScore: '8.0',
          toeflScore: '115',
          intendedMajors: ['Computer Science', 'Applied Math'],
        })
        .expect(200);
      expect(profRes.body.gpa).toBe('3.96 / 4.0');
      expect(profRes.body.actScore).toBe('35');

      // Add previous school then current school
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/schools`)
        .set('Cookie', studentACookies)
        .send({ name: 'Previous Middle School', isCurrent: true, years: '2019-2023' })
        .expect(201);

      const curSchoolRes = await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/schools`)
        .set('Cookie', studentACookies)
        .send({
          name: 'Bishkek STEM Lyceum',
          location: 'Bishkek, Kyrgyzstan',
          curriculum: 'AP + National Honors',
          isCurrent: true,
        })
        .expect(201);
      schoolId = curSchoolRes.body.id;

      // Student cannot self-verify academic record
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/records`)
        .set('Cookie', studentACookies)
        .send({
          term: 'Grade 11 Fall',
          gpa: '3.90 / 4.0',
          verificationStatus: VerificationStatus.VERIFIED,
        })
        .expect(403);

      // Student adds pending record
      const recRes = await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/records`)
        .set('Cookie', studentACookies)
        .send({
          term: 'Grade 11 Fall',
          academicYear: '2025-2026',
          gpa: '3.90 / 4.0',
          gradingScale: '4.0 Scale',
          classRank: 'Top 5%',
        })
        .expect(201);
      recordId = recRes.body.id;

      // Primary Curator updates & verifies record -> historical snapshot preserved!
      const updatedRec = await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentAId}/academic/records/${recordId}`)
        .set('Cookie', primaryCuratorCookies)
        .send({
          gpa: '3.95 / 4.0',
          verificationStatus: VerificationStatus.VERIFIED,
          changeReason: 'Verified against official stamped transcript',
        })
        .expect(200);
      expect(updatedRec.body.gpa).toBe('3.95 / 4.0');
      expect(updatedRec.body.verificationStatus).toBe(VerificationStatus.VERIFIED);

      const histRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentAId}/academic/records/${recordId}/history`)
        .set('Cookie', studentACookies)
        .expect(200);
      expect(histRes.body).toHaveLength(1);
      expect(histRes.body[0].gpa).toBe('3.90 / 4.0');
      expect(histRes.body[0].verificationStatus).toBe(VerificationStatus.PENDING);

      // Test score validation: reject invalid SAT (1700) and invalid IELTS (7.3)
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/test-scores`)
        .set('Cookie', studentACookies)
        .send({ testType: TestType.SAT, name: 'Digital SAT', score: '1700' })
        .expect(400);

      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/test-scores`)
        .set('Cookie', studentACookies)
        .send({ testType: TestType.IELTS, name: 'IELTS Academic', score: '7.3' })
        .expect(400);

      // Student cannot self-verify test score
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/test-scores`)
        .set('Cookie', studentACookies)
        .send({ testType: TestType.SAT, name: 'Digital SAT', score: '1530', isVerified: true })
        .expect(403);

      // Valid SAT score succeeds
      const tsRes = await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/test-scores`)
        .set('Cookie', studentACookies)
        .send({
          testType: TestType.SAT,
          name: 'Digital SAT',
          score: '1530',
          maxScore: '1600',
          sectionScores: { math: 790, rw: 740 },
        })
        .expect(201);
      testScoreId = tsRes.body.id;

      // Extracurricular activity & honor
      const actRes = await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/activities`)
        .set('Cookie', studentACookies)
        .send({
          category: StudentActivityCategory.AWARD_HONOR,
          title: 'National Olympiad Gold Medal',
          recognitionLevel: 'National',
          hoursPerWeek: 10,
          weeksPerYear: 40,
        })
        .expect(201);
      activityId = actRes.body.id;

      // Verify full academic GET returns schools (only 1 current), records + history, test scores, activities
      const fullRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentAId}/academic`)
        .set('Cookie', secondaryCuratorCookies)
        .expect(200);
      const currentSchools = fullRes.body.schools.filter((s: { isCurrent: boolean }) => s.isCurrent);
      expect(currentSchools).toHaveLength(1);
      expect(currentSchools[0].id).toBe(schoolId);
      expect(fullRes.body.testScores.some((t: { id: string }) => t.id === testScoreId)).toBe(true);
      expect(fullRes.body.activities.some((a: { id: string }) => a.id === activityId)).toBe(true);
    });

    it('Enforces Academic Profile permissions (Student A vs Student B, Secondary Curator read-only, Unassigned Curator)', async () => {
      // Student A cannot read or update Student B academic profile
      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentBId}/academic`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentBId}/academic`)
        .set('Cookie', studentACookies)
        .send({ gpa: '4.0' })
        .expect(403);

      // Secondary Curator is strictly read-only
      await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentAId}/academic`)
        .set('Cookie', secondaryCuratorCookies)
        .send({ gpa: '3.0' })
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/academic/schools`)
        .set('Cookie', secondaryCuratorCookies)
        .send({ name: 'Unauthorized School' })
        .expect(403);

      // Unassigned Curator cannot read Student A
      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentAId}/academic`)
        .set('Cookie', unassignedCuratorCookies)
        .expect(403);

      // Soft-archive activity works for Primary Curator
      await request(app.getHttpServer())
        .delete(`/api/v1/students/${studentAId}/academic/activities/${activityId}`)
        .set('Cookie', primaryCuratorCookies)
        .expect(200);
    });
  });

  describe('PART 2 — Goals, Milestones, Weighted Progress & Plan History', () => {
    let goal1Id: string;
    let goal2Id: string;
    let goal3Id: string;
    let milestoneId: string;

    it('Creates weighted goals, enforces Secondary Curator read-only and Student non-approval, computes consistent weighted progress', async () => {
      // Secondary Curator cannot create goals
      await request(app.getHttpServer())
        .post(`/api/v1/goals/students/${studentAId}`)
        .set('Cookie', secondaryCuratorCookies)
        .send({ title: 'Blocked Secondary Goal', weight: 20 })
        .expect(403);

      // Student cannot create goals
      await request(app.getHttpServer())
        .post(`/api/v1/goals/students/${studentAId}`)
        .set('Cookie', studentACookies)
        .send({ title: 'Blocked Student Goal', weight: 20 })
        .expect(403);

      // Primary Curator creates 3 goals (weights 30 + 50 + 20 = 100)
      const g1 = await request(app.getHttpServer())
        .post(`/api/v1/goals/students/${studentAId}`)
        .set('Cookie', primaryCuratorCookies)
        .send({
          title: 'Finalize Personal Statement',
          category: 'Essays',
          stage: GoalStage.ESSAYS_DOCS,
          priority: PriorityLevel.HIGH,
          weight: 30,
          milestones: [{ title: 'Complete Outline' }, { title: 'Submit First Draft' }],
        })
        .expect(201);
      goal1Id = g1.body.goal.id;
      milestoneId = g1.body.goal.milestones[0].id;
      expect(g1.body.weightedProgressPercent).toBe(0);

      const g2 = await request(app.getHttpServer())
        .post(`/api/v1/goals/students/${studentAId}`)
        .set('Cookie', primaryCuratorCookies)
        .send({ title: 'Achieve SAT 1500+', weight: 50, stage: GoalStage.TESTING })
        .expect(201);
      goal2Id = g2.body.goal.id;

      const g3 = await request(app.getHttpServer())
        .post(`/api/v1/goals/students/${studentAId}`)
        .set('Cookie', primaryCuratorCookies)
        .send({ title: 'Build Research Portfolio', weight: 20, stage: GoalStage.PROFILE_BUILDING })
        .expect(201);
      goal3Id = g3.body.goal.id;

      // Primary Curator edits goal1 -> planVersion increments to 2
      const editRes = await request(app.getHttpServer())
        .patch(`/api/v1/goals/${goal1Id}`)
        .set('Cookie', primaryCuratorCookies)
        .send({ description: 'Updated narrative criteria' })
        .expect(200);
      expect(editRes.body.goal.planVersion).toBe(2);

      // Primary Curator completes milestone 1 -> draft progress updates to 50%, confirmed progress still 0%
      await request(app.getHttpServer())
        .patch(`/api/v1/goals/${goal1Id}/milestones/${milestoneId}`)
        .set('Cookie', primaryCuratorCookies)
        .send({ isCompleted: true })
        .expect(200);

      // Student updates draft progress & submits goal1 for review
      await request(app.getHttpServer())
        .patch(`/api/v1/goals/${goal1Id}/student-progress`)
        .set('Cookie', studentACookies)
        .send({ progressPercent: 90, studentProgressNote: 'Draft ready for review' })
        .expect(200);

      const submitRes = await request(app.getHttpServer())
        .post(`/api/v1/goals/${goal1Id}/submit-review`)
        .set('Cookie', studentACookies)
        .send({ studentProgressNote: 'Please verify final essay' })
        .expect(200);
      expect(submitRes.body.status).toBe(GoalStatus.READY_FOR_REVIEW);

      // Unapproved READY_FOR_REVIEW goal must NOT count toward confirmed weighted progress!
      const beforeApproval = await request(app.getHttpServer())
        .get(`/api/v1/goals/students/${studentAId}`)
        .set('Cookie', studentACookies)
        .expect(200);
      expect(beforeApproval.body.weightedProgressPercent).toBe(0);

      // Student and Secondary Curator CANNOT approve goals
      await request(app.getHttpServer())
        .post(`/api/v1/goals/${goal1Id}/review`)
        .set('Cookie', studentACookies)
        .send({ decision: 'APPROVED' })
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/v1/goals/${goal1Id}/review`)
        .set('Cookie', secondaryCuratorCookies)
        .send({ decision: 'APPROVED' })
        .expect(403);

      // Primary Curator approves goal1 (weight 30 / 100 = 30%)
      const approveRes = await request(app.getHttpServer())
        .post(`/api/v1/goals/${goal1Id}/review`)
        .set('Cookie', primaryCuratorCookies)
        .send({ decision: 'APPROVED', feedback: 'Strong narrative and criteria met.' })
        .expect(200);
      expect(approveRes.body.goal.status).toBe(GoalStatus.COMPLETED);
      expect(approveRes.body.weightedProgressPercent).toBe(30);

      // Consistency across Student Profile & Curator Workload Dashboard!
      const stuProfile = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentAId}`)
        .set('Cookie', adminCookies)
        .expect(200);
      expect(stuProfile.body.weightedProgressPercent).toBe(30);
      expect(stuProfile.body.cachedProgressPercent).toBe(30);

      const curatorWorkload = await request(app.getHttpServer())
        .get(`/api/v1/curators/${primaryCuratorId}/workload`)
        .set('Cookie', primaryCuratorCookies)
        .expect(200);
      expect(curatorWorkload.body.averageStudentProgressPercent).toBe(30);

      // Archiving goal3 (weight 20) recalculates denominator to 30+50=80 -> round(30/80 * 100) = 38%
      const archiveRes = await request(app.getHttpServer())
        .post(`/api/v1/goals/${goal3Id}/archive`)
        .set('Cookie', primaryCuratorCookies)
        .expect(200);
      expect(archiveRes.body.weightedProgressPercent).toBe(38);

      // Verify goal history trail preserved (CREATED -> UPDATED -> SUBMITTED_FOR_REVIEW -> APPROVED)
      const historyRes = await request(app.getHttpServer())
        .get(`/api/v1/goals/${goal1Id}/history`)
        .set('Cookie', secondaryCuratorCookies)
        .expect(200);
      expect(historyRes.body.length).toBeGreaterThanOrEqual(4);
      expect(goal2Id).toBeDefined();
    });
  });

  describe('PART 3, 4 & 5 — University Catalog, Independent Applications & Requirement Review Lifecycle', () => {
    let universityId: string;
    let programId: string;
    let cycleId: string;
    let appAId: string;
    let reqId: string;

    it('Admin manages university catalog, programs, and cycles without duplicating institutions', async () => {
      // Non-admin cannot create universities
      await request(app.getHttpServer())
        .post('/api/v1/universities')
        .set('Cookie', primaryCuratorCookies)
        .send({ name: 'Unauthorized Uni', country: 'USA' })
        .expect(403);

      const uniName = `MIT Catalog ${tag}`;
      const uniRes = await request(app.getHttpServer())
        .post('/api/v1/universities')
        .set('Cookie', adminCookies)
        .send({
          name: uniName,
          country: 'USA',
          city: 'Cambridge',
          website: 'https://www.mit.edu',
          description: 'Leading STEM research university',
          applicationFee: '$75',
          tuitionInfo: '$61,990/yr',
          financialAidAvailable: true,
          financialAidInfo: 'Need-blind for international applicants',
          englishProficiencyReq: 'TOEFL 100+ / IELTS 7.5+',
          standardizedTestPolicy: 'SAT or ACT required',
          applicationDeadlines: { earlyAction: '2026-11-01', regularDecision: '2027-01-05' },
          admissionRequirements: { teacherRecs: 2, essays: 5 },
        })
        .expect(201);
      universityId = uniRes.body.id;

      // Duplicate university (case-insensitive name + country) rejected with 409!
      await request(app.getHttpServer())
        .post('/api/v1/universities')
        .set('Cookie', adminCookies)
        .send({ name: uniName.toLowerCase(), country: 'usa' })
        .expect(409);

      // Add program
      const progRes = await request(app.getHttpServer())
        .post(`/api/v1/universities/${universityId}/programs`)
        .set('Cookie', adminCookies)
        .send({
          name: 'Course 6-3 Computer Science',
          degreeLevel: 'Bachelor of Science',
          major: 'Computer Science',
        })
        .expect(201);
      programId = progRes.body.id;

      // Create admission cycle
      const cycRes = await request(app.getHttpServer())
        .post('/api/v1/universities/cycles')
        .set('Cookie', adminCookies)
        .send({ name: `Fall 2028 ${tag}`, deadlineAt: '2028-01-15T23:59:59.000Z' })
        .expect(201);
      cycleId = cycRes.body.id;

      // Search & filter catalog
      const searchRes = await request(app.getHttpServer())
        .get('/api/v1/universities')
        .set('Cookie', studentACookies)
        .query({ search: tag, country: 'USA', financialAidAvailable: 'true' })
        .expect(200);
      expect(searchRes.body.data.some((u: { id: string }) => u.id === universityId)).toBe(true);
    });

    it('Creates independent student applications for the same university and enforces requirement review lifecycle', async () => {
      // Secondary Curator cannot add application
      await request(app.getHttpServer())
        .post(`/api/v1/applications/students/${studentAId}`)
        .set('Cookie', secondaryCuratorCookies)
        .send({ universityId })
        .expect(403);

      // Primary Curator adds MIT to Student A
      const appARes = await request(app.getHttpServer())
        .post(`/api/v1/applications/students/${studentAId}`)
        .set('Cookie', primaryCuratorCookies)
        .send({
          universityId,
          programId,
          admissionCycleId: cycleId,
          intendedProgramName: 'B.S. Computer Science',
          major: 'Computer Science',
          applicationType: ApplicationType.EARLY_ACTION,
          deadlineAt: '2027-01-05T23:59:59.000Z',
          notes: 'Focus on transit optimizer project',
          internalNotes: 'Staff-only: strong chance with olympiad medal',
        })
        .expect(201);
      appAId = appARes.body.id;

      // Admin adds SAME catalog university to Student B -> independent record, zero catalog duplication
      const appBRes = await request(app.getHttpServer())
        .post(`/api/v1/applications/students/${studentBId}`)
        .set('Cookie', adminCookies)
        .send({ universityId, applicationType: ApplicationType.REGULAR_DECISION })
        .expect(201);
      expect(appBRes.body.id).not.toBe(appAId);
      expect(appBRes.body.universityId).toBe(universityId);

      // Student A reads own application -> internalNotes MUST be hidden!
      const stuAppRes = await request(app.getHttpServer())
        .get(`/api/v1/applications/${appAId}`)
        .set('Cookie', studentACookies)
        .expect(200);
      expect(stuAppRes.body.internalNotes).toBeUndefined();

      // Student A can update permitted fields, blocked from internalNotes / deadlineAt
      await request(app.getHttpServer())
        .patch(`/api/v1/applications/${appAId}`)
        .set('Cookie', studentACookies)
        .send({ status: ApplicationStatus.APPLYING, notes: 'Portal account created' })
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/api/v1/applications/${appAId}`)
        .set('Cookie', studentACookies)
        .send({ internalNotes: 'Student trying to inject staff note' })
        .expect(403);

      // Student B cannot access Student A's application
      await request(app.getHttpServer())
        .get(`/api/v1/applications/${appAId}`)
        .set('Cookie', studentBCookies)
        .expect(403);

      // Primary Curator reviews readiness
      const readinessRes = await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/readiness-review`)
        .set('Cookie', primaryCuratorCookies)
        .send({ readinessStatus: 'READY_TO_SUBMIT', internalNotes: 'All docs verified' })
        .expect(200);
      expect(readinessRes.body.readinessStatus).toBe('READY_TO_SUBMIT');

      // --- Requirement Lifecycle ---
      const reqRes = await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements`)
        .set('Cookie', primaryCuratorCookies)
        .send({
          title: 'Official High School Transcript',
          requirementType: ApplicationRequirementType.TRANSCRIPT,
          description: 'Stamped English translation',
          responsibleName: 'Student & School Registrar',
          dueAt: '2026-12-20T23:59:59.000Z',
        })
        .expect(201);
      reqId = reqRes.body.id;
      expect(reqRes.body.status).toBe(RequirementStatus.PENDING);

      // Attaching a document MUST NOT mark requirement COMPLETED!
      const attachRes = await request(app.getHttpServer())
        .patch(`/api/v1/applications/${appAId}/requirements/${reqId}`)
        .set('Cookie', studentACookies)
        .send({ documentId: studentADocId, notes: 'Uploaded scanned transcript' })
        .expect(200);
      expect(attachRes.body.documentId).toBe(studentADocId);
      expect(attachRes.body.status).toBe(RequirementStatus.IN_PROGRESS);
      expect(attachRes.body.completedAt).toBeNull();

      // Directly marking COMPLETED via PATCH is forbidden/rejected
      await request(app.getHttpServer())
        .patch(`/api/v1/applications/${appAId}/requirements/${reqId}`)
        .set('Cookie', studentACookies)
        .send({ status: RequirementStatus.COMPLETED })
        .expect(400);

      // Student submits requirement -> SUBMITTED + PENDING_REVIEW (still not COMPLETED)
      const subReq = await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements/${reqId}/submit`)
        .set('Cookie', studentACookies)
        .send({ notes: 'Ready for review' })
        .expect(200);
      expect(subReq.body.status).toBe(RequirementStatus.SUBMITTED);
      expect(subReq.body.reviewStatus).toBe(RequirementReviewStatus.PENDING_REVIEW);

      // Secondary Curator and Student CANNOT review requirements
      await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements/${reqId}/review`)
        .set('Cookie', secondaryCuratorCookies)
        .send({ decision: 'APPROVED' })
        .expect(403);

      await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements/${reqId}/review`)
        .set('Cookie', studentACookies)
        .send({ decision: 'APPROVED' })
        .expect(403);

      // Primary Curator requests revision, then approves
      const revReq = await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements/${reqId}/review`)
        .set('Cookie', primaryCuratorCookies)
        .send({ decision: 'REVISION_REQUIRED', feedback: 'Include Grade 11 midterm page' })
        .expect(200);
      expect(revReq.body.status).toBe(RequirementStatus.IN_PROGRESS);
      expect(revReq.body.reviewStatus).toBe(RequirementReviewStatus.REVISION_REQUIRED);

      await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements/${reqId}/submit`)
        .set('Cookie', studentACookies)
        .send({ notes: 'Added midterm page' })
        .expect(200);

      const approveReq = await request(app.getHttpServer())
        .post(`/api/v1/applications/${appAId}/requirements/${reqId}/review`)
        .set('Cookie', primaryCuratorCookies)
        .send({ decision: 'APPROVED', feedback: 'Transcript verified' })
        .expect(200);
      expect(approveReq.body.status).toBe(RequirementStatus.COMPLETED);
      expect(approveReq.body.reviewStatus).toBe(RequirementReviewStatus.APPROVED);
      expect(approveReq.body.completedAt).not.toBeNull();

      // Application requirement progress now shows 100%
      const finalApp = await request(app.getHttpServer())
        .get(`/api/v1/applications/${appAId}`)
        .set('Cookie', studentACookies)
        .expect(200);
      expect(finalApp.body.requirementProgress.completionPercent).toBe(100);
    });
  });

  describe('Swagger / OpenAPI 3.0 Complete Documentation Verification', () => {
    it('Generates a complete OpenAPI 3.0 spec covering all routes with summaries, tags, and responses', () => {
      const config = new DocumentBuilder()
        .setTitle('WISE Admissions Platform API')
        .setVersion('1.3.0')
        .addCookieAuth(AUTH_COOKIE_NAMES.ACCESS_TOKEN)
        .addBearerAuth()
        .build();

      const doc = SwaggerModule.createDocument(app, config);
      const paths = Object.entries(doc.paths);
      expect(paths.length).toBeGreaterThanOrEqual(50);

      let operationCount = 0;
      for (const [routePath, methods] of paths) {
        for (const [method, op] of Object.entries(methods as Record<string, Record<string, unknown>>)) {
          if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
          operationCount += 1;
          expect(op.summary || op.description).toBeTruthy();
          expect(Array.isArray(op.tags) && (op.tags as string[]).length > 0).toBe(true);
          expect(op.responses && Object.keys(op.responses as object).length > 0).toBe(true);
          expect(routePath.startsWith('/api/v1/')).toBe(true);
        }
      }

      expect(operationCount).toBeGreaterThanOrEqual(65);
    });
  });
});
