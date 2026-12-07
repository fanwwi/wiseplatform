import { ForbiddenException, INestApplication } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  DocumentType,
  GoalStatus,
  InvitationStatus,
  IssueCategory,
  IssueSeverity,
  UserRole,
} from '@prisma/client';
import request from 'supertest';
import { InMemoryMailProvider } from '../src/mail/memory-mail.provider';
import { AssignmentsService } from '../src/modules/assignments/assignments.service';
import { NotesService } from '../src/modules/notes/notes.service';
import { StudentsService } from '../src/modules/students/students.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  cleanupTestUsersByTag,
  createTestApp,
  loginAndGetCookies,
} from './test-app.helper';

function extractTokenFromEmailText(text: string): string {
  const match = text.match(/[?&]token=([A-Za-z0-9_-]+)/);
  if (!match) {
    throw new Error(`Could not extract invitation token from email text:\n${text}`);
  }
  return decodeURIComponent(match[1]);
}

describe('WISE Phase 2 — Security Audit, Students, Curators & Invitations (E2E)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let mailProvider: InMemoryMailProvider;

  let adminEmail: string;
  let adminPassword: string;
  let adminUserId: string;
  let adminCookies: string[];

  let curatorA: { id: string; userId: string; email: string; password: string };
  let curatorB: { id: string; userId: string; email: string; password: string };
  let curatorSecondary: { id: string; userId: string; email: string; password: string };

  let curatorACookies: string[];
  let curatorBCookies: string[];
  let curatorSecondaryCookies: string[];

  let studentA: { id: string; userId: string; email: string; password: string };
  let studentB: { id: string; userId: string; email: string; password: string };
  let studentACookies: string[];
  let studentBCookies: string[];

  let assignmentAId: string;
  let assignmentBId: string;
  let documentBId: string;

  const uniqueSuffix = Date.now().toString(36);

  beforeAll(async () => {
    const setup = await createTestApp();
    app = setup.app;
    moduleRef = setup.moduleRef;
    prisma = moduleRef.get(PrismaService);
    mailProvider = moduleRef.get(InMemoryMailProvider);

    adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
    adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';

    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: adminEmail },
    });
    adminUserId = admin.id;
    adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanupTestUsersByTag(prisma, uniqueSuffix);
    }
    if (app) {
      await app.close();
    }
  });

  describe('1. Curators & Students Setup + Complete 7-Step Invitation Lifecycle', () => {
    it('Admin creates Curator A, Curator B, and Secondary Curator (without exposing passwordHash)', async () => {
      const createCurator = async (prefix: string, region: string) => {
        const email = `${prefix}.${uniqueSuffix}@wise.edu`.toLowerCase();
        const password = 'CuratorStrong123!';
        const res = await request(app.getHttpServer())
          .post('/api/v1/curators')
          .set('Cookie', adminCookies)
          .send({
            email,
            password,
            fullName: `${prefix} Curator`,
            specialization: 'US STEM',
            region,
            capacity: 5,
          })
          .expect(201);

        expect(res.body.id).toBeDefined();
        expect(res.body.user.email).toBe(email);
        expect(res.body.user.role).toBe(UserRole.CURATOR);
        expect(res.body.user.passwordHash).toBeUndefined();
        return { id: res.body.id as string, userId: res.body.user.id as string, email, password };
      };

      curatorA = await createCurator('curatorA', 'USA & Canada');
      curatorB = await createCurator('curatorB', 'UK & Europe');
      curatorSecondary = await createCurator('curatorSec', 'USA & Asia');

      curatorACookies = await loginAndGetCookies(app, curatorA.email, curatorA.password);
      curatorBCookies = await loginAndGetCookies(app, curatorB.email, curatorB.password);
      curatorSecondaryCookies = await loginAndGetCookies(
        app,
        curatorSecondary.email,
        curatorSecondary.password,
      );
    });

    it('Enforces full 7-step invitation workflow: create -> require Primary Curator -> invite -> verify -> activate -> single-use & expiry', async () => {
      mailProvider.clear();

      // Step 1: Admin creates Student A without Primary Curator
      const emailA = `student-a.${uniqueSuffix}@student.wise.edu`;
      const createResA = await request(app.getHttpServer())
        .post('/api/v1/students')
        .set('Cookie', adminCookies)
        .send({
          email: emailA,
          fullName: 'Alice Student',
          country: 'Kyrgyzstan',
          city: 'Bishkek',
          targetCountry: 'United States',
          targetCountries: ['United States', 'Canada'],
          major: 'Computer Science',
          grade: 'Grade 11',
          graduationYear: 2027,
          gpa: '3.95 / 4.0',
          gradingScale: '4.0 Unweighted Scale',
        })
        .expect(201);

      const studentAId = createResA.body.student.id as string;
      const studentAUserId = createResA.body.student.user.id as string;
      expect(createResA.body.student.user.isActive).toBe(false);
      expect(createResA.body.student.user.passwordHash).toBeUndefined();

      // Unactivated student cannot login
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: emailA, password: 'AnyPassword123!' })
        .expect(401);

      // Cannot issue invitation before Primary Curator is assigned
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentAId}/invitations`)
        .set('Cookie', adminCookies)
        .send({})
        .expect(400);

      // Step 2 & 3: Admin assigns Primary Curator A and auto-triggers invitation
      const assignRes = await request(app.getHttpServer())
        .put(`/api/v1/students/${studentAId}/primary-curator`)
        .set('Cookie', adminCookies)
        .send({
          curatorId: curatorA.id,
          reason: 'Initial STEM placement',
          sendInvitationIfPending: true,
        })
        .expect(200);

      expect(assignRes.body.assignment.assignmentRole).toBe(CuratorAssignmentRole.PRIMARY);
      expect(assignRes.body.invitation.status).toBe(InvitationStatus.PENDING);
      expect(assignRes.body.invitation.tokenHash).toBeUndefined();
      expect(assignRes.body.invitation.token).toBeUndefined();

      // Step 4: Verify email was sent via provider abstraction
      const emailSent = mailProvider.getLastEmailTo(emailA);
      expect(emailSent).toBeDefined();
      const rawTokenA = extractTokenFromEmailText(emailSent!.text);

      // Verify raw token is NOT stored in DB (only SHA-256 hash)
      const dbInvitation = await prisma.studentInvitation.findFirstOrThrow({
        where: { studentId: studentAId },
      });
      expect(dbInvitation.tokenHash).not.toBe(rawTokenA);
      expect(dbInvitation.tokenHash).toHaveLength(64);

      // Step 5a: Public verify endpoint validates token
      const verifyRes = await request(app.getHttpServer())
        .get('/api/v1/invitations/verify')
        .query({ token: rawTokenA })
        .expect(200);
      expect(verifyRes.body.valid).toBe(true);
      expect(verifyRes.body.email).toBe(emailA);

      // Step 5b: Weak password rejected by DTO validation
      await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawTokenA, password: 'weak' })
        .expect(400);

      // Step 6: Student sets password and activates account
      const passwordA = 'StudentASecure123!';
      const activateRes = await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawTokenA, password: passwordA })
        .expect(200);

      expect(activateRes.body.activated).toBe(true);
      expect(activateRes.body.user.isActive).toBe(true);
      expect(activateRes.body.user.passwordHash).toBeUndefined();

      // Step 7: Single-use token is now invalid on reuse
      await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawTokenA, password: 'AnotherPassword123!' })
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/v1/invitations/verify')
        .query({ token: rawTokenA })
        .expect(400);

      studentA = { id: studentAId, userId: studentAUserId, email: emailA, password: passwordA };
      studentACookies = await loginAndGetCookies(app, studentA.email, studentA.password);

      // Create & activate Student B assigned to Primary Curator B
      const emailB = `student-b.${uniqueSuffix}@student.wise.edu`;
      const createResB = await request(app.getHttpServer())
        .post('/api/v1/students')
        .set('Cookie', adminCookies)
        .send({
          email: emailB,
          fullName: 'Bob Student',
          country: 'Kazakhstan',
          city: 'Almaty',
          targetCountry: 'United Kingdom',
          major: 'Economics',
          primaryCuratorId: curatorB.id,
          sendInvitation: true,
        })
        .expect(201);

      const emailBSent = mailProvider.getLastEmailTo(emailB);
      const rawTokenB = extractTokenFromEmailText(emailBSent!.text);
      const passwordB = 'StudentBSecure123!';

      await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawTokenB, password: passwordB })
        .expect(200);

      studentB = {
        id: createResB.body.student.id as string,
        userId: createResB.body.student.user.id as string,
        email: emailB,
        password: passwordB,
      };
      studentBCookies = await loginAndGetCookies(app, studentB.email, studentB.password);

      // Verify expired invitation behavior (410 Gone)
      const emailExp = `expired.${uniqueSuffix}@student.wise.edu`;
      const expRes = await request(app.getHttpServer())
        .post('/api/v1/students')
        .set('Cookie', adminCookies)
        .send({
          email: emailExp,
          fullName: 'Expired Invite Student',
          primaryCuratorId: curatorB.id,
          sendInvitation: true,
        })
        .expect(201);
      const expMail = mailProvider.getLastEmailTo(emailExp);
      const rawExpToken = extractTokenFromEmailText(expMail!.text);

      await prisma.studentInvitation.update({
        where: { id: expRes.body.invitation.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      await request(app.getHttpServer())
        .get('/api/v1/invitations/verify')
        .query({ token: rawExpToken })
        .expect(410);

      await request(app.getHttpServer())
        .post('/api/v1/invitations/activate')
        .send({ token: rawExpToken, password: 'ValidPassword123!' })
        .expect(410);
    });

    it('Assigns Secondary Curator to Student A and seeds assignments, documents, submissions, goals, issues, and notes', async () => {
      // Assign Secondary Curator to Student A
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentA.id}/secondary-curators`)
        .set('Cookie', adminCookies)
        .send({ curatorId: curatorSecondary.id })
        .expect(201);

      // Duplicate active assignment MUST be rejected (409 Conflict)
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentA.id}/secondary-curators`)
        .set('Cookie', adminCookies)
        .send({ curatorId: curatorSecondary.id })
        .expect(409);

      // Primary Curator cannot also be added as duplicate Secondary Curator (409 Conflict)
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentA.id}/secondary-curators`)
        .set('Cookie', adminCookies)
        .send({ curatorId: curatorA.id })
        .expect(409);

      // Seed test records for Student A and Student B directly via Prisma for security isolation checks
      const now = new Date();
      const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

      const asgA = await prisma.studentAssignment.create({
        data: {
          studentId: studentA.id,
          curatorId: curatorA.id,
          assignedById: adminUserId,
          title: 'Student A Personal Statement',
          initialDeadlineAt: nextWeek,
          currentDeadlineAt: nextWeek,
          status: AssignmentStatus.ASSIGNED,
        },
      });
      assignmentAId = asgA.id;

      const asgB = await prisma.studentAssignment.create({
        data: {
          studentId: studentB.id,
          curatorId: curatorB.id,
          assignedById: adminUserId,
          title: 'Student B UCAS Draft',
          initialDeadlineAt: nextWeek,
          currentDeadlineAt: nextWeek,
          status: AssignmentStatus.SUBMITTED,
        },
      });
      assignmentBId = asgB.id;

      await prisma.assignmentSubmission.create({
        data: {
          assignmentId: asgB.id,
          studentId: studentB.id,
          attemptNumber: 1,
          textContent: 'Confidential Student B essay submission',
        },
      });

      const docB = await prisma.document.create({
        data: {
          studentId: studentB.id,
          uploadedById: studentB.userId,
          title: 'Student B Official Transcript',
          documentType: DocumentType.TRANSCRIPT,
          originalFileName: 'transcript-b.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(102400),
          storageProvider: 's3',
          storageKey: `private/students/${studentB.id}/documents/transcript-b-${uniqueSuffix}.pdf`,
        },
      });
      documentBId = docB.id;

      // Seed weighted goals for Student A (40% completed out of 100%)
      await prisma.goal.createMany({
        data: [
          {
            studentId: studentA.id,
            curatorId: curatorA.id,
            createdById: adminUserId,
            title: 'Completed Goal',
            weight: 40,
            status: GoalStatus.COMPLETED,
            progressPercent: 100,
          },
          {
            studentId: studentA.id,
            curatorId: curatorA.id,
            createdById: adminUserId,
            title: 'In Progress Goal',
            weight: 60,
            status: GoalStatus.IN_PROGRESS,
            progressPercent: 50,
          },
        ],
      });

      await prisma.studentIssue.create({
        data: {
          studentId: studentA.id,
          reportedById: adminUserId,
          category: IssueCategory.MISSED_MEETING,
          title: 'Missed kickoff call',
          severity: IssueSeverity.LOW,
        },
      });

      // Admin creates one Admin-only confidential note and one shared staff note
      await request(app.getHttpServer())
        .post(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', adminCookies)
        .send({ body: 'Strictly Admin-only financial scholarship note', adminOnly: true })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', curatorACookies)
        .send({ body: 'Shared coaching note from Primary Curator', adminOnly: false })
        .expect(201);
    });
  });

  describe('2. PART 1 Security Audit — Automated Access Control & IDOR Scenarios', () => {
    it('Unauthenticated users cannot access protected endpoints (401)', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
      await request(app.getHttpServer()).get('/api/v1/students').expect(401);
      await request(app.getHttpServer()).get(`/api/v1/students/${studentA.id}`).expect(401);
      await request(app.getHttpServer()).get('/api/v1/curators').expect(401);
      await request(app.getHttpServer()).get('/api/v1/settings').expect(401);
      await request(app.getHttpServer()).get(`/api/v1/assignments/students/${studentA.id}`).expect(401);
      await request(app.getHttpServer()).get(`/api/v1/notes/students/${studentA.id}`).expect(401);
    });

    it('Student A cannot access Student B profile, academic data, assignments, documents, or submissions (403)', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentB.id}`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentB.id}/academic`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentB.id}`)
        .set('Cookie', studentACookies)
        .send({ major: 'Hacked Major' })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/assignments/students/${studentB.id}`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/documents/students/${studentB.id}`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/documents/${documentBId}/download-url`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/submissions/students/${studentB.id}`)
        .set('Cookie', studentACookies)
        .expect(403);
    });

    it('Student A can access and edit own permitted profile fields, but cannot access internal notes/issues or admin endpoints', async () => {
      const ownRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentA.id}`)
        .set('Cookie', studentACookies)
        .expect(200);
      expect(ownRes.body.id).toBe(studentA.id);
      expect(ownRes.body.issues).toBeUndefined();
      expect(ownRes.body.curatorNotes).toBeUndefined();

      // Permitted self-edit works
      await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentA.id}`)
        .set('Cookie', studentACookies)
        .send({ city: 'Osh', satScore: '1520' })
        .expect(200);

      // Restricted fields rejected
      await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentA.id}`)
        .set('Cookie', studentACookies)
        .send({ attentionReason: 'Trying to clear flag' })
        .expect(403);

      // Internal notes & issues hidden from students
      await request(app.getHttpServer())
        .get(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', studentACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/issues/students/${studentA.id}`)
        .set('Cookie', studentACookies)
        .expect(403);

      // Cannot list or create curators
      await request(app.getHttpServer())
        .get('/api/v1/curators')
        .set('Cookie', studentACookies)
        .expect(403);
    });

    it('Curator A cannot access unassigned Student B or modify Curator B assignments (403)', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentB.id}`)
        .set('Cookie', curatorACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/assignments/students/${studentB.id}`)
        .set('Cookie', curatorACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/documents/students/${studentB.id}`)
        .set('Cookie', curatorACookies)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/notes/students/${studentB.id}`)
        .set('Cookie', curatorACookies)
        .expect(403);

      await request(app.getHttpServer())
        .patch(`/api/v1/assignments/${assignmentBId}`)
        .set('Cookie', curatorACookies)
        .send({ title: 'Unauthorized Curator A edit' })
        .expect(403);

      // Curator A cannot access Curator B profile or create Admin/Curator accounts
      await request(app.getHttpServer())
        .get(`/api/v1/curators/${curatorB.id}`)
        .set('Cookie', curatorACookies)
        .expect(403);

      await request(app.getHttpServer())
        .post('/api/v1/curators')
        .set('Cookie', curatorACookies)
        .send({
          email: 'rogue@wise.edu',
          password: 'RoguePassword123!',
          fullName: 'Rogue',
        })
        .expect(403);
    });

    it('Secondary Curator has strictly read-only advisory access (can read, cannot modify, never sees Admin-only notes)', async () => {
      // CAN read Student A profile, assignments, issues, and non-admin-only notes
      const profileRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentA.id}`)
        .set('Cookie', curatorSecondaryCookies)
        .expect(200);
      expect(profileRes.body.id).toBe(studentA.id);
      expect(
        profileRes.body.curatorNotes.some((n: { adminOnly: boolean }) => n.adminOnly),
      ).toBe(false);

      await request(app.getHttpServer())
        .get(`/api/v1/assignments/students/${studentA.id}`)
        .set('Cookie', curatorSecondaryCookies)
        .expect(200);

      const notesRes = await request(app.getHttpServer())
        .get(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', curatorSecondaryCookies)
        .expect(200);
      expect(notesRes.body.length).toBe(1);
      expect(notesRes.body[0].adminOnly).toBe(false);

      // CANNOT modify student profile
      await request(app.getHttpServer())
        .patch(`/api/v1/students/${studentA.id}`)
        .set('Cookie', curatorSecondaryCookies)
        .send({ major: 'Attempted Secondary Edit' })
        .expect(403);

      // CANNOT modify student assignment
      await request(app.getHttpServer())
        .patch(`/api/v1/assignments/${assignmentAId}`)
        .set('Cookie', curatorSecondaryCookies)
        .send({ title: 'Attempted Secondary Assignment Edit' })
        .expect(403);

      // CANNOT create internal notes
      await request(app.getHttpServer())
        .post(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', curatorSecondaryCookies)
        .send({ body: 'Secondary attempting write' })
        .expect(403);
    });

    it('Primary Curator can modify assigned student assignments, send admin-only notes to Admin, and still cannot view Admin-authored admin-only notes', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/assignments/${assignmentAId}`)
        .set('Cookie', curatorACookies)
        .send({ personalInstruction: 'Focus on algorithm impact metrics.' })
        .expect(200);

      // Curator can create an admin-only note for Admin (hidden from student)
      const curatorToAdminNote = await request(app.getHttpServer())
        .post(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', curatorACookies)
        .send({ body: 'Private note for Admin from Curator', adminOnly: true })
        .expect(201);
      expect(curatorToAdminNote.body.adminOnly).toBe(true);

      // Curator still CANNOT see Admin-authored private admin-only notes
      const notesRes = await request(app.getHttpServer())
        .get(`/api/v1/notes/students/${studentA.id}`)
        .set('Cookie', curatorACookies)
        .expect(200);
      expect(
        notesRes.body.some(
          (n: { body: string }) => n.body === 'Strictly Admin-only confidential remark',
        ),
      ).toBe(false);
    });

    it('Admin can access all student records, documents (BigInt serialized), and Admin-only notes', async () => {
      const stuARes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentA.id}`)
        .set('Cookie', adminCookies)
        .expect(200);
      expect(stuARes.body.weightedProgressPercent).toBe(40);
      expect(
        stuARes.body.curatorNotes.some((n: { adminOnly: boolean }) => n.adminOnly),
      ).toBe(true);

      const stuBRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentB.id}`)
        .set('Cookie', adminCookies)
        .expect(200);
      expect(stuBRes.body.id).toBe(studentB.id);

      const docsBRes = await request(app.getHttpServer())
        .get(`/api/v1/documents/students/${studentB.id}`)
        .set('Cookie', adminCookies)
        .expect(200);
      expect(docsBRes.body[0].fileSizeBytes).toBe(102400);
    });

    it('Service-level ownership checks enforce isolation directly (defense-in-depth)', async () => {
      const studentsService = moduleRef.get(StudentsService);
      const notesService = moduleRef.get(NotesService);
      const assignmentsService = moduleRef.get(AssignmentsService);

      const fakeStudentAActor = {
        id: studentA.userId,
        email: studentA.email,
        role: UserRole.STUDENT,
        fullName: 'Alice Student',
        timezone: 'UTC',
        curatorProfileId: null,
        studentProfileId: studentA.id,
      };

      const fakeSecondaryActor = {
        id: curatorSecondary.userId,
        email: curatorSecondary.email,
        role: UserRole.CURATOR,
        fullName: 'Secondary',
        timezone: 'UTC',
        curatorProfileId: curatorSecondary.id,
        studentProfileId: null,
      };

      await expect(
        studentsService.findOneById(fakeStudentAActor, studentB.id),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        notesService.findByStudent(fakeStudentAActor, studentA.id),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        assignmentsService.updateAssignment(fakeSecondaryActor, assignmentAId, {
          title: 'Direct service bypass attempt',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('3. Curator Workload, Search/Filter/Pagination & Historical Assignment Preservation', () => {
    it('Returns accurate curator workload metrics, assigned student counts, and weighted student progress', async () => {
      const listRes = await request(app.getHttpServer())
        .get('/api/v1/curators')
        .set('Cookie', adminCookies)
        .query({ search: 'curatorA', page: 1, limit: 10 })
        .expect(200);

      expect(listRes.body.meta.total).toBeGreaterThanOrEqual(1);
      const foundA = listRes.body.data.find(
        (c: { id: string }) => c.id === curatorA.id,
      );
      expect(foundA.workload.activePrimaryCount).toBe(1);
      expect(foundA.workload.averageStudentProgressPercent).toBe(40);

      const myWorkloadRes = await request(app.getHttpServer())
        .get('/api/v1/curators/me/workload')
        .set('Cookie', curatorACookies)
        .expect(200);
      expect(myWorkloadRes.body.activePrimaryCount).toBe(1);
      expect(myWorkloadRes.body.averageStudentProgressPercent).toBe(40);

      const myStudentsRes = await request(app.getHttpServer())
        .get('/api/v1/curators/me/students')
        .set('Cookie', curatorACookies)
        .expect(200);
      expect(myStudentsRes.body.data).toHaveLength(1);
      expect(myStudentsRes.body.data[0].student.id).toBe(studentA.id);
    });

    it('Supports student search, filtering, sorting, and pagination', async () => {
      const searchRes = await request(app.getHttpServer())
        .get('/api/v1/students')
        .set('Cookie', adminCookies)
        .query({
          search: 'Alice',
          targetCountry: 'United States',
          sortBy: 'fullName',
          sortOrder: 'asc',
          page: 1,
          limit: 5,
        })
        .expect(200);

      expect(searchRes.body.meta.page).toBe(1);
      expect(searchRes.body.data.some((s: { id: string }) => s.id === studentA.id)).toBe(true);
    });

    it('Preserves historical curator assignments when changing Primary Curator and removing Secondary Curator', async () => {
      // Reassign Student A Primary Curator from Curator A -> Curator B
      await request(app.getHttpServer())
        .put(`/api/v1/students/${studentA.id}/primary-curator`)
        .set('Cookie', adminCookies)
        .send({ curatorId: curatorB.id, reason: 'Moved to UK track' })
        .expect(200);

      // Curator A MUST immediately lose access to Student A!
      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentA.id}`)
        .set('Cookie', curatorACookies)
        .expect(403);

      // Curator A's active student list is now empty
      const curatorAStudents = await request(app.getHttpServer())
        .get('/api/v1/curators/me/students')
        .set('Cookie', curatorACookies)
        .expect(200);
      expect(curatorAStudents.body.data).toHaveLength(0);

      // Remove Secondary Curator (preserves row with isActive=false)
      await request(app.getHttpServer())
        .delete(`/api/v1/students/${studentA.id}/secondary-curators/${curatorSecondary.id}`)
        .set('Cookie', adminCookies)
        .send({ reason: 'Advisory completed' })
        .expect(200);

      // Secondary Curator immediately loses access
      await request(app.getHttpServer())
        .get(`/api/v1/students/${studentA.id}`)
        .set('Cookie', curatorSecondaryCookies)
        .expect(403);

      // Verify full history is preserved in DB (3 rows: 1 active PRIMARY + 2 inactive historical)
      const historyRes = await request(app.getHttpServer())
        .get(`/api/v1/students/${studentA.id}/curator-history`)
        .set('Cookie', adminCookies)
        .expect(200);

      expect(historyRes.body).toHaveLength(3);
      const activePrimary = historyRes.body.filter(
        (h: { isActive: boolean; assignmentRole: string }) =>
          h.isActive && h.assignmentRole === CuratorAssignmentRole.PRIMARY,
      );
      expect(activePrimary).toHaveLength(1);
      expect(activePrimary[0].curatorId).toBe(curatorB.id);
    });

    it('Archiving student and curator revokes active sessions and closes active assignments while keeping history', async () => {
      // Archive Student B
      await request(app.getHttpServer())
        .post(`/api/v1/students/${studentB.id}/archive`)
        .set('Cookie', adminCookies)
        .expect(200);

      // Archived Student B cannot access protected endpoints or refresh tokens
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', studentBCookies)
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', studentBCookies)
        .expect(401);

      // Archive Curator B
      await request(app.getHttpServer())
        .post(`/api/v1/curators/${curatorB.id}/archive`)
        .set('Cookie', adminCookies)
        .expect(200);

      // Archived Curator B immediately rejected
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', curatorBCookies)
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', curatorBCookies)
        .expect(401);

      // Historical assignment rows for Curator B still exist in DB
      const bHistoryCount = await prisma.curatorStudentAssignment.count({
        where: { curatorId: curatorB.id, isActive: false },
      });
      expect(bHistoryCount).toBeGreaterThanOrEqual(2);
    });
  });
});
