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

describe('Full MENTOR Role Integration (E2E — Real PostgreSQL, Auth, RBAC, Assignments & Curator Coexistence)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runTag = `mentor-e2e-${Date.now()}`;
  const testPassword = 'MentorRoleTest!2026';

  let adminEmail: string;
  let adminPassword: string;

  const mentorAEmail = `mentor-a.${runTag}@wise.edu`;
  const mentorBEmail = `mentor-b.${runTag}@wise.edu`;
  const curatorEmail = `curator.${runTag}@wise.edu`;
  const student1Email = `stu1.${runTag}@wise.edu`;
  const student2Email = `stu2.${runTag}@wise.edu`;

  let curatorProfileId: string;
  let student1Id: string;
  let student2Id: string;
  let mentorAId: string;
  let mentorBId: string;

  beforeAll(async () => {
    const setup = await createTestApp({ nodeEnv: 'test' });
    app = setup.app;
    prisma = setup.moduleRef.get(PrismaService);
    adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@wise.edu').toLowerCase();
    adminPassword = process.env.INITIAL_ADMIN_PASSWORD || '';

    const passwordHash = await hashPasswordArgon2id(testPassword);

    const [curatorUser, stu1User, stu2User] = await Promise.all([
      prisma.user.create({
        data: {
          email: curatorEmail,
          passwordHash,
          role: UserRole.CURATOR,
          fullName: 'Coexisting Curator',
          initials: 'CC',
          isActive: true,
          curatorProfile: {
            create: {
              status: CuratorStatus.ACTIVE,
              activatedAt: new Date(),
              capacity: 20,
            },
          },
        },
        include: { curatorProfile: true },
      }),
      prisma.user.create({
        data: {
          email: student1Email,
          passwordHash,
          role: UserRole.STUDENT,
          fullName: 'Mentor Test Student One',
          initials: 'S1',
          isActive: true,
          studentProfile: {
            create: { country: 'Kyrgyzstan', major: 'Computer Science' },
          },
        },
        include: { studentProfile: true },
      }),
      prisma.user.create({
        data: {
          email: student2Email,
          passwordHash,
          role: UserRole.STUDENT,
          fullName: 'Mentor Test Student Two',
          initials: 'S2',
          isActive: true,
          studentProfile: {
            create: { country: 'Kazakhstan', major: 'Economics' },
          },
        },
        include: { studentProfile: true },
      }),
    ]);

    curatorProfileId = curatorUser.curatorProfile!.id;
    student1Id = stu1User.studentProfile!.id;
    student2Id = stu2User.studentProfile!.id;

    // Assign Student 1 to the Curator as PRIMARY (must remain untouched by Mentor assignments)
    await prisma.curatorStudentAssignment.create({
      data: {
        curatorId: curatorProfileId,
        studentId: student1Id,
        assignmentRole: CuratorAssignmentRole.PRIMARY,
        isActive: true,
      },
    });
  }, 30000);

  afterAll(async () => {
    if (prisma) {
      // Clean mentor-specific rows for tagged test users before generic cleanup
      const taggedUsers = await prisma.user.findMany({
        where: { email: { contains: runTag }, role: { not: UserRole.ADMIN } },
        select: {
          id: true,
          mentorProfile: { select: { id: true } },
          studentProfile: { select: { id: true } },
        },
      });
      const mentorIds = taggedUsers
        .map((u) => u.mentorProfile?.id)
        .filter((id): id is string => Boolean(id));
      const stuIds = taggedUsers
        .map((u) => u.studentProfile?.id)
        .filter((id): id is string => Boolean(id));
      if (mentorIds.length > 0 || stuIds.length > 0) {
        await prisma.mentorStudentAssignment.deleteMany({
          where: {
            OR: [
              ...(mentorIds.length > 0 ? [{ mentorId: { in: mentorIds } }] : []),
              ...(stuIds.length > 0 ? [{ studentId: { in: stuIds } }] : []),
            ],
          },
        });
        await prisma.mentorAvailability.deleteMany({
          where: { mentorId: { in: mentorIds } },
        });
        await prisma.meeting.deleteMany({
          where: { mentorId: { in: mentorIds } },
        });
        await prisma.activityLog.updateMany({
          where: { mentorId: { in: mentorIds } },
          data: { mentorId: null },
        });
        await prisma.mentorProfile.deleteMany({
          where: { id: { in: mentorIds } },
        });
      }
      await cleanupTestUsersByTag(prisma, runTag);
    }
    if (app) {
      await app.close();
    }
  });

  it('executes complete Mentor lifecycle, strict RBAC isolation, reassignment, deactivation, and Curator coexistence', async () => {
    const adminCookies = await loginAndGetCookies(app, adminEmail, adminPassword);
    const curatorCookies = await loginAndGetCookies(app, curatorEmail, testPassword);

    // 1. ADMIN creates Mentor A (starts PENDING) and Mentor B
    const createARes = await request(app.getHttpServer())
      .post('/api/v1/mentors')
      .set('Cookie', adminCookies)
      .send({
        email: mentorAEmail,
        password: testPassword,
        fullName: 'Mentor Alpha',
        specialization: 'STEM Mentorship',
        region: 'USA',
        capacity: 20,
      })
      .expect(201);
    mentorAId = createARes.body.mentor.id;
    expect(createARes.body.mentor.status).toBe('PENDING');
    expect(createARes.body.mentor.user.role).toBe('MENTOR');

    const createBRes = await request(app.getHttpServer())
      .post('/api/v1/mentors')
      .set('Cookie', adminCookies)
      .send({
        email: mentorBEmail,
        password: testPassword,
        fullName: 'Mentor Beta',
        specialization: 'Essay Mentorship',
        region: 'Europe',
        capacity: 20,
      })
      .expect(201);
    mentorBId = createBRes.body.mentor.id;

    // Cannot assign students while Mentor A is still PENDING
    await request(app.getHttpServer())
      .post(`/api/v1/mentors/${mentorAId}/assignments`)
      .set('Cookie', adminCookies)
      .send({ studentIds: [student1Id] })
      .expect(409);

    // PENDING Mentor A can log in to /auth/me but is blocked from student/workspace routes
    const pendingMentorACookies = await loginAndGetCookies(app, mentorAEmail, testPassword);
    const pendingMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', pendingMentorACookies)
      .expect(200);
    expect(pendingMe.body.role).toBe('MENTOR');
    expect(pendingMe.body.mentorProfileId).toBe(mentorAId);
    expect(pendingMe.body.mentorStatus).toBe('PENDING');

    await request(app.getHttpServer())
      .get('/api/v1/mentors/me/students')
      .set('Cookie', pendingMentorACookies)
      .expect(403);

    // 2. ADMIN activates Mentor A & Mentor B
    const actARes = await request(app.getHttpServer())
      .post(`/api/v1/mentors/${mentorAId}/activate`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(actARes.body.status).toBe('ACTIVE');

    await request(app.getHttpServer())
      .post(`/api/v1/mentors/${mentorBId}/activate`)
      .set('Cookie', adminCookies)
      .expect(200);

    // 3. ADMIN assigns Student 1 to Mentor A (preserving Student 1's Curator!)
    const assignRes = await request(app.getHttpServer())
      .post(`/api/v1/mentors/${mentorAId}/assignments`)
      .set('Cookie', adminCookies)
      .send({ studentIds: [student1Id], reason: 'Initial STEM mentorship' })
      .expect(201);
    expect(assignRes.body.assignedCount).toBe(1);

    // 4. Mentor A logs in and verifies active session + refresh token rotation
    const mentorACookies = await loginAndGetCookies(app, mentorAEmail, testPassword);
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(meRes.body.role).toBe('MENTOR');
    expect(meRes.body.mentorStatus).toBe('ACTIVE');

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', mentorACookies)
      .expect(200);

    // 5. Mentor A sees ONLY assigned Student 1 (not Student 2)
    const myStudentsRes = await request(app.getHttpServer())
      .get('/api/v1/mentors/me/students')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(myStudentsRes.body.data).toHaveLength(1);
    expect(myStudentsRes.body.data[0].student.id).toBe(student1Id);

    const studentsListRes = await request(app.getHttpServer())
      .get('/api/v1/students')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(studentsListRes.body.data.map((s: any) => s.id)).toEqual([student1Id]);

    // 6. Mentor A opens Student 1's profile (200) and is FORBIDDEN on Student 2 (403) and Admin routes (403)
    const stu1Profile = await request(app.getHttpServer())
      .get(`/api/v1/students/${student1Id}`)
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(stu1Profile.body.id).toBe(student1Id);
    // Both Curator and Mentor coexist independently on Student 1!
    expect(stu1Profile.body.curatorAssignments.some((a: any) => a.curatorId === curatorProfileId)).toBe(true);
    expect(stu1Profile.body.mentorAssignments.some((a: any) => a.mentorId === mentorAId)).toBe(true);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${student2Id}`)
      .set('Cookie', mentorACookies)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/mentors')
      .set('Cookie', mentorACookies)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/curators')
      .set('Cookie', mentorACookies)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/mentors/${mentorBId}`)
      .set('Cookie', mentorACookies)
      .expect(403);

    // 7. Mentor A performs authorized educational workflows on Student 1
    //    (Roadmap update, Goal creation, Workload, Notifications, Statistics, self-profile edit)
    const roadmapUpdate = await request(app.getHttpServer())
      .patch(`/api/v1/students/${student1Id}`)
      .set('Cookie', mentorACookies)
      .send({ roadmapUrl: 'https://notion.so/wise/mentor-alpha-roadmap' })
      .expect(200);
    expect(roadmapUpdate.body.roadmapUrl).toBe('https://notion.so/wise/mentor-alpha-roadmap');

    const goalRes = await request(app.getHttpServer())
      .post(`/api/v1/goals/students/${student1Id}`)
      .set('Cookie', mentorACookies)
      .send({
        title: 'Complete MIT Research Abstract',
        stage: 'PROFILE_BUILDING',
        priority: 'HIGH',
        weight: 20,
      })
      .expect(201);
    expect(goalRes.body.goal.studentId).toBe(student1Id);

    const workloadRes = await request(app.getHttpServer())
      .get('/api/v1/mentors/me/workload')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(workloadRes.body.activeStudentCount).toBe(1);

    const statsRes = await request(app.getHttpServer())
      .get('/api/v1/statistics')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(statsRes.body.role).toBe('MENTOR');
    expect(statsRes.body.curator.students.totalAssigned).toBe(1);

    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(Array.isArray(notifRes.body.data)).toBe(true);

    // Mentor A can edit own bio, but CANNOT change own capacity/status
    await request(app.getHttpServer())
      .patch(`/api/v1/mentors/${mentorAId}`)
      .set('Cookie', mentorACookies)
      .send({ bio: 'Updated STEM mentoring focus' })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/mentors/${mentorAId}`)
      .set('Cookie', mentorACookies)
      .send({ capacity: 35 })
      .expect(403);

    // 8. ADMIN reassigns Student 1 from Mentor A to Mentor B
    await request(app.getHttpServer())
      .put(`/api/v1/students/${student1Id}/mentor`)
      .set('Cookie', adminCookies)
      .send({ mentorId: mentorBId, reason: 'Shifted to essay mentorship' })
      .expect(200);

    // 9. Previous Mentor A IMMEDIATELY loses access to Student 1
    await request(app.getHttpServer())
      .get(`/api/v1/students/${student1Id}`)
      .set('Cookie', mentorACookies)
      .expect(403);

    const mentorAAfter = await request(app.getHttpServer())
      .get('/api/v1/mentors/me/students')
      .set('Cookie', mentorACookies)
      .expect(200);
    expect(mentorAAfter.body.data).toHaveLength(0);

    // 10. New Mentor B logs in and IMMEDIATELY has access to Student 1
    const mentorBCookies = await loginAndGetCookies(app, mentorBEmail, testPassword);
    const mentorBStudents = await request(app.getHttpServer())
      .get('/api/v1/mentors/me/students')
      .set('Cookie', mentorBCookies)
      .expect(200);
    expect(mentorBStudents.body.data).toHaveLength(1);
    expect(mentorBStudents.body.data[0].student.id).toBe(student1Id);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${student1Id}`)
      .set('Cookie', mentorBCookies)
      .expect(200);

    // 11. Existing Curator STILL works identically and was NOT overwritten!
    const curatorStudents = await request(app.getHttpServer())
      .get('/api/v1/curators/me/students')
      .set('Cookie', curatorCookies)
      .expect(200);
    expect(
      curatorStudents.body.data.some((r: any) => r.student.id === student1Id),
    ).toBe(true);

    await request(app.getHttpServer())
      .patch(`/api/v1/students/${student1Id}`)
      .set('Cookie', curatorCookies)
      .send({ grade: 'Grade 12' })
      .expect(200);

    // 12. ADMIN removes Mentor B from Student 1 -> Mentor B loses access, history preserved, Curator still active
    await request(app.getHttpServer())
      .delete(`/api/v1/students/${student1Id}/mentor`)
      .set('Cookie', adminCookies)
      .send({ reason: 'Mentorship track completed' })
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/students/${student1Id}`)
      .set('Cookie', mentorBCookies)
      .expect(403);

    const historyRes = await request(app.getHttpServer())
      .get(`/api/v1/students/${student1Id}/mentor-history`)
      .set('Cookie', adminCookies)
      .expect(200);
    expect(historyRes.body.length).toBe(2);
    expect(historyRes.body.every((h: any) => h.isActive === false)).toBe(true);

    // 13. ADMIN deactivates Mentor A -> sessions revoked and login rejected
    await request(app.getHttpServer())
      .post(`/api/v1/mentors/${mentorAId}/deactivate`)
      .set('Cookie', adminCookies)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', mentorACookies)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: mentorAEmail, password: testPassword })
      .expect(401);
  }, 45000);
});
