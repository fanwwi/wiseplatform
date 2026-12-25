import { ForbiddenException } from '@nestjs/common';
import {
  AssignmentStatus,
  CuratorAssignmentRole,
  DocumentSourceType,
  MeetingStatus,
  PriorityLevel,
  ReviewDecision,
  StaffTaskStatus,
  StudentRequestStatus,
  StudentRequestType,
  StudentStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../common/services/ownership.service';
import { AssignmentsController } from './assignments/assignments.controller';
import { AssignmentsService } from './assignments/assignments.service';
import { DocumentsService } from './documents/documents.service';
import { MeetingsController } from './meetings/meetings.controller';
import { MeetingsService } from './meetings/meetings.service';
import { StudentRequestReviewDecision } from './requests/dto/requests.dto';
import { RequestsService } from './requests/requests.service';
import { StudentsService } from './students/students.service';
import { SubmissionsService } from './submissions/submissions.service';

/**
 * Mandatory Authorization & Isolation Regression Suite:
 *
 * Dataset:
 * - Curator A -> Student A1, Student A2
 * - Curator B -> Student B1, Student B2
 * - Mentor A  -> Student M1 (+ shared access to Student A1 to verify cross-role isolation)
 * - Mentor B  -> Student M2
 * - Personal Tasks: Task A (Curator A), Task B (Curator B), Task C (Mentor A), Task D (Mentor B)
 */
describe('WISE — Strict Staff Workspace Isolation (Curator, Mentor, Cross-Role, Personal Tasks, Requests, Meetings, Admin, Cache)', () => {
  const adminActor: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@wise.edu',
    fullName: 'Platform Admin',
    role: UserRole.ADMIN,
    timezone: 'UTC',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: null,
  };

  const curatorA: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000011',
    email: 'curatorA@wise.edu',
    fullName: 'Curator A',
    role: UserRole.CURATOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: '10000000-0000-4000-8000-000000000011',
    mentorProfileId: null,
  };

  const curatorB: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000012',
    email: 'curatorB@wise.edu',
    fullName: 'Curator B',
    role: UserRole.CURATOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: '10000000-0000-4000-8000-000000000012',
    mentorProfileId: null,
  };

  const mentorA: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000021',
    email: 'mentorA@wise.edu',
    fullName: 'Mentor A',
    role: UserRole.MENTOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: '20000000-0000-4000-8000-000000000021',
  };

  const mentorB: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000022',
    email: 'mentorB@wise.edu',
    fullName: 'Mentor B',
    role: UserRole.MENTOR,
    timezone: 'Asia/Bishkek',
    studentProfileId: null,
    curatorProfileId: null,
    mentorProfileId: '20000000-0000-4000-8000-000000000022',
  };

  const students = {
    A1: { id: '30000000-0000-4000-8000-000000000101', userId: '00000000-0000-4000-8000-000000000101', fullName: 'Amina A1', email: 'a1@wise.edu' },
    A2: { id: '30000000-0000-4000-8000-000000000102', userId: '00000000-0000-4000-8000-000000000102', fullName: 'Alina A2', email: 'a2@wise.edu' },
    B1: { id: '30000000-0000-4000-8000-000000000201', userId: '00000000-0000-4000-8000-000000000201', fullName: 'Bakyt B1', email: 'b1@wise.edu' },
    B2: { id: '30000000-0000-4000-8000-000000000202', userId: '00000000-0000-4000-8000-000000000202', fullName: 'Bermet B2', email: 'b2@wise.edu' },
    M1: { id: '30000000-0000-4000-8000-000000000301', userId: '00000000-0000-4000-8000-000000000301', fullName: 'Malika M1', email: 'm1@wise.edu' },
    M2: { id: '30000000-0000-4000-8000-000000000302', userId: '00000000-0000-4000-8000-000000000302', fullName: 'Murat M2', email: 'm2@wise.edu' },
  };

  function createHarness() {
    const db = {
      curatorAssignments: [
        { id: 'csa-a1', curatorId: curatorA.curatorProfileId!, studentId: students.A1.id, assignmentRole: CuratorAssignmentRole.PRIMARY, isActive: true, assignedAt: new Date() },
        { id: 'csa-a2', curatorId: curatorA.curatorProfileId!, studentId: students.A2.id, assignmentRole: CuratorAssignmentRole.PRIMARY, isActive: true, assignedAt: new Date() },
        { id: 'csa-b1', curatorId: curatorB.curatorProfileId!, studentId: students.B1.id, assignmentRole: CuratorAssignmentRole.PRIMARY, isActive: true, assignedAt: new Date() },
        { id: 'csa-b2', curatorId: curatorB.curatorProfileId!, studentId: students.B2.id, assignmentRole: CuratorAssignmentRole.PRIMARY, isActive: true, assignedAt: new Date() },
      ] as any[],
      mentorAssignments: [
        // Mentor A has M1 and ALSO shares A1 with Curator A (cross-role shared student!)
        { id: 'msa-m1', mentorId: mentorA.mentorProfileId!, studentId: students.M1.id, isActive: true, assignedAt: new Date() },
        { id: 'msa-a1', mentorId: mentorA.mentorProfileId!, studentId: students.A1.id, isActive: true, assignedAt: new Date() },
        { id: 'msa-m2', mentorId: mentorB.mentorProfileId!, studentId: students.M2.id, isActive: true, assignedAt: new Date() },
      ] as any[],
      assignments: [] as any[],
      submissions: [] as any[],
      documents: [] as any[],
      staffTasks: [] as any[],
      requests: [] as any[],
      meetings: [
        {
          id: '40000000-0000-4000-8000-000000000011',
          title: 'Curator A Session with A1',
          curatorId: curatorA.curatorProfileId!,
          mentorId: null,
          studentId: students.A1.id,
          scheduledStartAt: new Date('2027-02-01T10:00:00Z'),
          scheduledEndAt: new Date('2027-02-01T10:30:00Z'),
          status: MeetingStatus.COMPLETED,
          archivedAt: null,
        },
        {
          id: '40000000-0000-4000-8000-000000000012',
          title: 'Curator B Session with B1',
          curatorId: curatorB.curatorProfileId!,
          mentorId: null,
          studentId: students.B1.id,
          scheduledStartAt: new Date('2027-02-01T11:00:00Z'),
          scheduledEndAt: new Date('2027-02-01T11:30:00Z'),
          status: MeetingStatus.COMPLETED,
          archivedAt: null,
        },
      ] as any[],
      deadlines: [] as any[],
      notifications: [] as any[],
      activityLogs: [] as any[],
    };

    const usersById: Record<string, any> = {
      [adminActor.id]: { id: adminActor.id, fullName: adminActor.fullName, email: adminActor.email, role: UserRole.ADMIN, isActive: true, archivedAt: null },
      [curatorA.id]: { id: curatorA.id, fullName: curatorA.fullName, email: curatorA.email, role: UserRole.CURATOR, isActive: true, archivedAt: null, curatorProfile: { id: curatorA.curatorProfileId } },
      [curatorB.id]: { id: curatorB.id, fullName: curatorB.fullName, email: curatorB.email, role: UserRole.CURATOR, isActive: true, archivedAt: null, curatorProfile: { id: curatorB.curatorProfileId } },
      [mentorA.id]: { id: mentorA.id, fullName: mentorA.fullName, email: mentorA.email, role: UserRole.MENTOR, isActive: true, archivedAt: null, mentorProfile: { id: mentorA.mentorProfileId } },
      [mentorB.id]: { id: mentorB.id, fullName: mentorB.fullName, email: mentorB.email, role: UserRole.MENTOR, isActive: true, archivedAt: null, mentorProfile: { id: mentorB.mentorProfileId } },
      ...Object.fromEntries(
        Object.values(students).map((s) => [
          s.userId,
          { id: s.userId, fullName: s.fullName, email: s.email, role: UserRole.STUDENT, isActive: true, archivedAt: null },
        ]),
      ),
    };

    const studentById = Object.fromEntries(Object.values(students).map((s) => [s.id, s]));
    const curatorByProfileId: Record<string, any> = {
      [curatorA.curatorProfileId!]: { id: curatorA.curatorProfileId!, userId: curatorA.id, status: 'ACTIVE', capacity: 20, archivedAt: null, user: usersById[curatorA.id] },
      [curatorB.curatorProfileId!]: { id: curatorB.curatorProfileId!, userId: curatorB.id, status: 'ACTIVE', capacity: 20, archivedAt: null, user: usersById[curatorB.id] },
    };
    const mentorByProfileId: Record<string, any> = {
      [mentorA.mentorProfileId!]: { id: mentorA.mentorProfileId!, userId: mentorA.id, status: 'ACTIVE', capacity: 20, archivedAt: null, user: usersById[mentorA.id] },
      [mentorB.mentorProfileId!]: { id: mentorB.mentorProfileId!, userId: mentorB.id, status: 'ACTIVE', capacity: 20, archivedAt: null, user: usersById[mentorB.id] },
    };

    const hydrateStudent = (studentId: string) => {
      const s = studentById[studentId];
      if (!s) return null;
      return {
        id: s.id,
        userId: s.userId,
        status: StudentStatus.ACTIVE,
        archivedAt: null,
        user: usersById[s.userId],
        curatorAssignments: db.curatorAssignments
          .filter((c) => c.studentId === studentId && c.isActive)
          .map((c) => ({ ...c, curator: curatorByProfileId[c.curatorId] })),
        mentorAssignments: db.mentorAssignments
          .filter((m) => m.studentId === studentId && m.isActive)
          .map((m) => ({ ...m, mentor: mentorByProfileId[m.mentorId] })),
      };
    };

    const hydrateAssignment = (row: any) => ({
      ...row,
      assignedBy: usersById[row.assignedById] ?? null,
      responsibleReviewer: row.responsibleReviewerId ? usersById[row.responsibleReviewerId] ?? null : null,
      rejectedBy: row.rejectedById ? usersById[row.rejectedById] ?? null : null,
      curator: row.curatorId ? curatorByProfileId[row.curatorId] ?? null : null,
      mentor: row.mentorId ? mentorByProfileId[row.mentorId] ?? null : null,
      student: hydrateStudent(row.studentId),
      submissions: db.submissions.filter((s) => s.assignmentId === row.id),
      reviews: [],
      reviewComments: [],
      checklistItems: [],
      category: { id: 'cat-1', name: 'Essays' },
      goal: null,
      milestone: null,
      meeting: null,
      template: null,
    });

    const matchesGeneric = (row: any, where: any): boolean => {
      if (!where) return true;
      for (const [key, cond] of Object.entries(where)) {
        if (cond === undefined) continue;
        if (key === 'AND') {
          const list = Array.isArray(cond) ? cond : [cond];
          if (!list.every((c) => matchesGeneric(row, c))) return false;
          continue;
        }
        if (key === 'OR') {
          const list = Array.isArray(cond) ? cond : [cond];
          if (!list.some((c) => matchesGeneric(row, c))) return false;
          continue;
        }
        if (key === 'student' && typeof cond === 'object' && cond !== null) {
          const stu = hydrateStudent(row.studentId);
          if ((cond as any).user?.fullName?.contains) {
            const term = String((cond as any).user.fullName.contains).toLowerCase();
            if (!stu?.user?.fullName?.toLowerCase().includes(term)) return false;
          }
          continue;
        }
        if (key === 'assignedBy' && typeof cond === 'object' && cond !== null) {
          const u = usersById[row.assignedById];
          if ((cond as any).role && u?.role !== (cond as any).role) return false;
          if ((cond as any).fullName?.contains) {
            const term = String((cond as any).fullName.contains).toLowerCase();
            if (!u?.fullName?.toLowerCase().includes(term)) return false;
          }
          if ((cond as any).curatorProfile?.id && u?.curatorProfile?.id !== (cond as any).curatorProfile.id) return false;
          if ((cond as any).mentorProfile?.id && u?.mentorProfile?.id !== (cond as any).mentorProfile.id) return false;
          continue;
        }
        if (key === 'responsibleReviewer' && typeof cond === 'object' && cond !== null) {
          const u = usersById[row.responsibleReviewerId];
          if ((cond as any).curatorProfile?.id && u?.curatorProfile?.id !== (cond as any).curatorProfile.id) return false;
          if ((cond as any).mentorProfile?.id && u?.mentorProfile?.id !== (cond as any).mentorProfile.id) return false;
          continue;
        }
        if (key === 'category' && typeof cond === 'object' && cond !== null) {
          if ((cond as any).name?.contains) {
            const term = String((cond as any).name.contains).toLowerCase();
            if (!'essays'.includes(term)) return false;
          }
          continue;
        }

        const val = row[key];
        if (cond === null) {
          if (val !== null && val !== undefined) return false;
        } else if (typeof cond === 'object') {
          const obj = cond as Record<string, any>;
          if ('in' in obj && !obj.in.includes(val)) return false;
          if ('not' in obj) {
            if (obj.not === null && (val === null || val === undefined)) return false;
            if (obj.not !== null && val === obj.not) return false;
          }
          if ('contains' in obj) {
            const hay = String(val ?? '').toLowerCase();
            if (!hay.includes(String(obj.contains).toLowerCase())) return false;
          }
          if ('lt' in obj && !(val && new Date(val) < new Date(obj.lt))) return false;
          if ('gte' in obj && !(val && new Date(val) >= new Date(obj.gte))) return false;
          if ('lte' in obj && !(val && new Date(val) <= new Date(obj.lte))) return false;
        } else if (val !== cond) {
          return false;
        }
      }
      return true;
    };

    const hydrateTask = (t: any) => ({
      ...t,
      ownerUser: usersById[t.ownerUserId] ?? null,
      meeting: t.meetingId ? db.meetings.find((m) => m.id === t.meetingId) ?? null : null,
      student: t.studentId ? hydrateStudent(t.studentId) : null,
    });

    const hydrateRequest = (r: any) => ({
      ...r,
      student: hydrateStudent(r.studentId),
      curator: r.curatorId ? curatorByProfileId[r.curatorId] ?? null : null,
      mentor: r.mentorId ? mentorByProfileId[r.mentorId] ?? null : null,
      category: { id: 'rcat-1', nameEn: 'Essay Review', nameRu: 'Проверка эссе', color: '#2563eb', isActive: true },
      reviewedBy: r.reviewedById ? usersById[r.reviewedById] : null,
      attachments: [],
    });

    let seq = 1;
    const prisma: any = {
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      curatorProfile: {
        findUnique: jest.fn(async ({ where }: any) => curatorByProfileId[where.id] ?? null),
      },
      mentorProfile: {
        findUnique: jest.fn(async ({ where }: any) => mentorByProfileId[where.id] ?? null),
      },
      curatorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.find((c) => matchesGeneric(c, where)) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.filter((c) => matchesGeneric(c, where)),
        ),
        count: jest.fn(async ({ where }: any) =>
          db.curatorAssignments.filter((c) => matchesGeneric(c, where)).length,
        ),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const hits = db.curatorAssignments.filter((c) => matchesGeneric(c, where));
          hits.forEach((h) => Object.assign(h, data));
          return { count: hits.length };
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `csa-${seq++}`, assignedAt: new Date(), ...data };
          db.curatorAssignments.push(row);
          return { ...row, curator: curatorByProfileId[row.curatorId] };
        }),
      },
      mentorStudentAssignment: {
        findFirst: jest.fn(async ({ where }: any) =>
          db.mentorAssignments.find((m) => matchesGeneric(m, where)) ?? null,
        ),
        findMany: jest.fn(async ({ where }: any) =>
          db.mentorAssignments.filter((m) => matchesGeneric(m, where)),
        ),
      },
      studentProfile: {
        findUnique: jest.fn(async ({ where }: any) => hydrateStudent(where.id)),
        update: jest.fn(async ({ where }: any) => hydrateStudent(where.id)),
      },
      studentAssignment: {
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `50000000-0000-4000-8000-000000000${String(seq++).padStart(3, '0')}`,
            rescheduleCount: 0,
            revisionCount: 0,
            missedDeadlineCount: 0,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.assignments.push(row);
          return hydrateAssignment(row);
        }),
        findUnique: jest.fn(async ({ where }: any) => {
          const found = db.assignments.find((a) => a.id === where.id);
          return found ? hydrateAssignment(found) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const found = db.assignments.find((a) => a.id === where.id);
          if (!found) throw new Error('Not found');
          return hydrateAssignment(found);
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.assignments.filter((a) => matchesGeneric(a, where)).map(hydrateAssignment),
        ),
        count: jest.fn(async ({ where }: any) =>
          db.assignments.filter((a) => matchesGeneric(a, where)).length,
        ),
        update: jest.fn(async ({ where, data }: any) => {
          const found = db.assignments.find((a) => a.id === where.id);
          Object.assign(found, data, { updatedAt: new Date() });
          return hydrateAssignment(found);
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const hits = db.assignments.filter((a) => matchesGeneric(a, where));
          hits.forEach((h) => Object.assign(h, data));
          return { count: hits.length };
        }),
      },
      assignmentSubmission: {
        findUnique: jest.fn(async ({ where }: any) => {
          const sub = db.submissions.find((s) => s.id === where.id);
          if (!sub) return null;
          const asg = db.assignments.find((a) => a.id === sub.assignmentId);
          return { ...sub, assignment: asg };
        }),
        findMany: jest.fn(async ({ where }: any) =>
          db.submissions.filter((s) => {
            if (where.studentId && s.studentId !== where.studentId) return false;
            if (where.assignmentId && s.assignmentId !== where.assignmentId) return false;
            if (where.assignment) {
              const asg = db.assignments.find((a) => a.id === s.assignmentId);
              if (!asg || !matchesGeneric(asg, where.assignment)) return false;
            }
            return true;
          }),
        ),
      },
      document: {
        findFirst: jest.fn(async ({ where }: any) =>
          db.documents.find((d) => d.id === where.id && !d.archivedAt) ?? null,
        ),
      },
      documentBinary: {
        findUnique: jest.fn(async ({ where }: any) => ({ documentId: where.documentId })),
      },
      meeting: {
        findFirst: jest.fn(async ({ where }: any) => {
          const m = db.meetings.find((row) => row.id === where.id && !row.archivedAt);
          if (!m) return null;
          return {
            ...m,
            student: hydrateStudent(m.studentId),
            curator: m.curatorId ? curatorByProfileId[m.curatorId] : null,
            mentor: m.mentorId ? mentorByProfileId[m.mentorId] : null,
            followUpTasks: [],
            homeworkAssignments: [],
            staffTasks: db.staffTasks.filter((t) => !t.archivedAt && t.meetingId === m.id).map(hydrateTask),
          };
        }),
      },
      meetingStaffTask: {
        findMany: jest.fn(async ({ where }: any) =>
          db.staffTasks.filter((t) => matchesGeneric(t, where)).map(hydrateTask),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = db.staffTasks.find((t) => t.id === where.id && !t.archivedAt);
          return found ? hydrateTask(found) : null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `60000000-0000-4000-8000-000000000${String(seq++).padStart(3, '0')}`,
            status: StaffTaskStatus.PENDING,
            isCompleted: false,
            completedAt: null,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.staffTasks.push(row);
          return hydrateTask(row);
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const found = db.staffTasks.find((t) => t.id === where.id);
          Object.assign(found, data, { updatedAt: new Date() });
          return hydrateTask(found);
        }),
      },
      studentRequestCategory: {
        findFirst: jest.fn(async () => ({ id: 'rcat-1', nameEn: 'Essay Review' })),
      },
      studentRequest: {
        findMany: jest.fn(async ({ where }: any) =>
          db.requests.filter((r) => matchesGeneric(r, where)).map(hydrateRequest),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = db.requests.find((r) => r.id === where.id && !r.archivedAt);
          return found ? hydrateRequest(found) : null;
        }),
        findUniqueOrThrow: jest.fn(async ({ where }: any) => {
          const found = db.requests.find((r) => r.id === where.id);
          return hydrateRequest(found);
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `70000000-0000-4000-8000-000000000${String(seq++).padStart(3, '0')}`,
            revisionCount: 0,
            feedback: null,
            reviewedById: null,
            reviewedAt: null,
            archivedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          db.requests.push(row);
          return hydrateRequest(row);
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const hits = db.requests.filter((r) => matchesGeneric(r, where));
          hits.forEach((h) => Object.assign(h, data, { updatedAt: new Date() }));
          return { count: hits.length };
        }),
        count: jest.fn(async ({ where }: any) =>
          db.requests.filter((r) => matchesGeneric(r, where)).length,
        ),
      },
      deadline: {
        create: jest.fn(async ({ data }: any) => {
          const dl = { id: `dl-${seq++}`, ...data };
          db.deadlines.push(dl);
          return dl;
        }),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      notification: {
        create: jest.fn(async ({ data }: any) => {
          db.notifications.push(data);
          return data;
        }),
      },
      activityLog: {
        create: jest.fn(async ({ data }: any) => {
          db.activityLogs.push(data);
          return data;
        }),
      },
    };

    const notificationsService: any = {
      dispatch: jest.fn(async (payload: any) => {
        db.notifications.push(payload);
        return payload;
      }),
    };
    const storageMock: any = {
      isConfigured: () => false,
      getProviderName: () => 'local',
    };

    const ownershipService = new OwnershipService(prisma);
    const assignmentsService = new AssignmentsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const submissionsService = new SubmissionsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const documentsService = new DocumentsService(
      prisma,
      ownershipService,
      storageMock,
    );
    const meetingsService = new MeetingsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const requestsService = new RequestsService(
      prisma,
      ownershipService,
      notificationsService,
    );
    const studentsService = new StudentsService(
      prisma,
      ownershipService,
      notificationsService,
    );

    return {
      db,
      ownershipService,
      assignmentsService,
      submissionsService,
      documentsService,
      meetingsService,
      requestsService,
      studentsService,
    };
  }

  it('enforces complete Curator, Mentor, Cross-Role, Attachment, Personal Task, Request, Meeting, Admin, and Cache isolation', async () => {
    const {
      db,
      assignmentsService,
      submissionsService,
      documentsService,
      meetingsService,
      requestsService,
      studentsService,
    } = createHarness();

    const dueNext3Days = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const dueNext20Days = new Date(Date.now() + 20 * 86_400_000).toISOString();

    // Seed assignments across Curators A/B and Mentors A/B
    const curA_A1 = await assignmentsService.createForStudent(curatorA, students.A1.id, {
      title: 'University Research (A1)',
      description: 'Line 1\nLine 2',
      deadlineAt: dueNext3Days,
    });
    const curA_A2 = await assignmentsService.createForStudent(curatorA, students.A2.id, {
      title: 'Motivation Letter (A2)',
      deadlineAt: dueNext20Days,
    });
    const curB_B1 = await assignmentsService.createForStudent(curatorB, students.B1.id, {
      title: 'Curator B Confidential Essay (B1)',
      deadlineAt: dueNext3Days,
    });
    const curB_B2 = await assignmentsService.createForStudent(curatorB, students.B2.id, {
      title: 'Curator B Financial Aid Plan (B2)',
      deadlineAt: dueNext20Days,
    });
    const menA_M1 = await assignmentsService.createForStudent(mentorA, students.M1.id, {
      title: 'Mentor A Research Paper (M1)',
      deadlineAt: dueNext3Days,
    });
    // Shared student A1 also receives an assignment from Mentor A!
    const menA_A1 = await assignmentsService.createForStudent(mentorA, students.A1.id, {
      title: 'Mentor A STEM Lab (Shared A1)',
      deadlineAt: dueNext3Days,
    });
    const menB_M2 = await assignmentsService.createForStudent(mentorB, students.M2.id, {
      title: 'Mentor B Portfolio (M2)',
      deadlineAt: dueNext3Days,
    });

    // Attach submissions & private documents to Curator B's assignment and Mentor A's shared-student assignment
    db.submissions.push(
      { id: 'sub-b1', assignmentId: curB_B1.id, studentId: students.B1.id, attemptNumber: 1 },
      { id: 'sub-men-a1', assignmentId: menA_A1.id, studentId: students.A1.id, attemptNumber: 1 },
    );
    db.documents.push(
      {
        id: 'doc-b1',
        studentId: students.B1.id,
        uploadedById: students.B1.userId,
        title: 'B1 Draft.pdf',
        originalFileName: 'B1-Draft.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(1024),
        sourceType: DocumentSourceType.FILE,
        storageProvider: 'local',
        storageKey: 'students/b1/draft.pdf',
        archivedAt: null,
        resources: [],
        submissionAttachments: [{ submission: { assignmentId: curB_B1.id } }],
      },
      {
        id: 'doc-men-a1',
        studentId: students.A1.id,
        uploadedById: students.A1.userId,
        title: 'Mentor A1 Lab.pdf',
        originalFileName: 'Lab.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(2048),
        sourceType: DocumentSourceType.FILE,
        storageProvider: 'local',
        storageKey: 'students/a1/lab.pdf',
        archivedAt: null,
        resources: [],
        submissionAttachments: [{ submission: { assignmentId: menA_A1.id } }],
      },
    );

    // =========================================================================
    // 1. CURATOR ISOLATION
    // =========================================================================
    const curAList = await assignmentsService.findAll(curatorA, { page: 1, limit: 20, includeArchived: false });
    expect(curAList.data.map((a) => a.id).sort()).toEqual([curA_A1.id, curA_A2.id].sort());
    expect(curAList.summary.total).toBe(2);
    expect(curAList.summary.dueThisWeek).toBe(1);
    // Counters must NOT leak other roles' stats
    expect(curAList.summary.byRole).toBeUndefined();
    // Serialized student payload must NOT leak Mentor A's name/email to Curator A
    const a1Row = curAList.data.find((a) => a.id === curA_A1.id)!;
    expect(a1Row.student?.mentorAssignments).toEqual([]);
    expect(a1Row.mentor).toBeNull();

    // Curator A cannot filter or search to find Curator B's or Mentor A's assignments
    const curASearchB = await assignmentsService.findAll(curatorA, { search: 'Confidential', page: 1, limit: 20, includeArchived: false });
    expect(curASearchB.data).toHaveLength(0);
    const curAAskMentor = await assignmentsService.findAll(curatorA, { ownerRole: 'MENTOR', page: 1, limit: 20, includeArchived: false });
    expect(curAAskMentor.data).toHaveLength(0);
    expect(curAAskMentor.summary.byRole).toBeUndefined();
    await expect(
      assignmentsService.findAll(curatorA, { studentId: students.B1.id, page: 1, limit: 20, includeArchived: false }),
    ).rejects.toThrow(ForbiddenException);

    // Curator A cannot retrieve, edit, review, or inspect Curator B's assignments or attachments
    await expect(assignmentsService.findById(curatorA, curB_B1.id)).rejects.toThrow(ForbiddenException);
    await expect(assignmentsService.updateAssignment(curatorA, curB_B1.id, { title: 'Hijack' })).rejects.toThrow(ForbiddenException);
    await expect(
      assignmentsService.createReview(curatorA, curB_B1.id, { decision: ReviewDecision.APPROVED }),
    ).rejects.toThrow(ForbiddenException);
    await expect(submissionsService.findById(curatorA, 'sub-b1')).rejects.toThrow(ForbiddenException);
    await expect(documentsService.getPrivateDownloadUrl(curatorA, 'doc-b1')).rejects.toThrow(ForbiddenException);

    // =========================================================================
    // 2. MENTOR ISOLATION
    // =========================================================================
    const menAList = await assignmentsService.findAll(mentorA, { page: 1, limit: 20, includeArchived: false });
    expect(menAList.data.map((a) => a.id).sort()).toEqual([menA_M1.id, menA_A1.id].sort());
    expect(menAList.summary.total).toBe(2);
    expect(menAList.summary.byRole).toBeUndefined();
    // Mentor A cannot see M2 or retrieve Mentor B's assignment by ID
    await expect(assignmentsService.findById(mentorA, menB_M2.id)).rejects.toThrow(ForbiddenException);
    await expect(
      assignmentsService.findAll(mentorA, { studentId: students.M2.id, page: 1, limit: 20, includeArchived: false }),
    ).rejects.toThrow(ForbiddenException);

    // =========================================================================
    // 3. CROSS-ROLE ISOLATION ON SHARED STUDENT A1
    // =========================================================================
    // Curator A cannot retrieve Mentor A's assignment (or its submission/attachment) even on shared Student A1!
    await expect(assignmentsService.findById(curatorA, menA_A1.id)).rejects.toThrow(ForbiddenException);
    await expect(submissionsService.findById(curatorA, 'sub-men-a1')).rejects.toThrow(ForbiddenException);
    await expect(documentsService.getPrivateDownloadUrl(curatorA, 'doc-men-a1')).rejects.toThrow(ForbiddenException);
    const curAStudentSubs = await submissionsService.findByStudent(curatorA, students.A1.id);
    expect(curAStudentSubs).toHaveLength(0);

    // Mentor A cannot retrieve Curator A's assignment even on shared Student A1!
    await expect(assignmentsService.findById(mentorA, curA_A1.id)).rejects.toThrow(ForbiddenException);
    const menAStudentAssignments = await assignmentsService.findByStudent(mentorA, students.A1.id);
    expect(menAStudentAssignments.map((a) => a.id)).toEqual([menA_A1.id]);

    // =========================================================================
    // 4. PERSONAL TASKS ISOLATION (Task A, B, C, D) + OWNER PROTECTION
    // =========================================================================
    const taskA = await meetingsService.createStaffTask(curatorA, {
      title: 'Personal Task A',
      description: 'First line\nSecond line',
      priority: PriorityLevel.HIGH,
      studentId: students.A1.id,
      // Attempt to inject ownerUserId must NEVER succeed (ownerUserId is always actor.id)
      ...({ ownerUserId: curatorB.id } as any),
    });
    expect(taskA.task.ownerUserId).toBe(curatorA.id);

    const taskB = await meetingsService.createStaffTask(curatorB, {
      title: 'Personal Task B',
      studentId: students.B1.id,
    });
    const taskC = await meetingsService.createStaffTask(mentorA, {
      title: 'Personal Task C',
      studentId: students.M1.id,
    });
    const taskD = await meetingsService.createStaffTask(mentorB, {
      title: 'Personal Task D',
      studentId: students.M2.id,
    });

    // Staff cannot associate a private task with an unauthorized student
    await expect(
      meetingsService.createStaffTask(curatorA, {
        title: 'Unauthorized student task',
        studentId: students.B1.id,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Curator A sees ONLY Task A; cannot read/edit/delete Task B or Task C
    expect((await meetingsService.getPersonalTasksWorkspace(curatorA, {})).items.map((i) => i.id)).toEqual([taskA.task.id]);
    await expect(meetingsService.getStaffTaskById(curatorA, taskB.task.id)).rejects.toThrow(ForbiddenException);
    await expect(meetingsService.getStaffTaskById(curatorA, taskC.task.id)).rejects.toThrow(ForbiddenException);
    await expect(meetingsService.updateStaffTask(mentorA, taskD.task.id, { title: 'Tamper' })).rejects.toThrow(ForbiddenException);
    await expect(meetingsService.getStaffTaskById(mentorA, taskA.task.id)).rejects.toThrow(ForbiddenException);

    // Complete -> Reopen -> Edit -> Delete own personal task
    const completed = await meetingsService.updateStaffTask(curatorA, taskA.task.id, {
      status: StaffTaskStatus.COMPLETED,
    });
    expect(completed.task.isCompleted).toBe(true);
    const reopened = await meetingsService.updateStaffTask(curatorA, taskA.task.id, {
      status: StaffTaskStatus.PENDING,
    });
    expect(reopened.task.isCompleted).toBe(false);
    await meetingsService.deleteStaffTask(curatorA, taskA.task.id);
    expect((await meetingsService.getPersonalTasksWorkspace(curatorA, {})).items).toHaveLength(0);

    // =========================================================================
    // 5. STUDENT REQUESTS SYNC & REASSIGNMENT VISIBILITY
    // =========================================================================
    const studentA1Actor: AuthenticatedUser = {
      id: students.A1.userId,
      email: students.A1.email,
      fullName: students.A1.fullName,
      role: UserRole.STUDENT,
      timezone: 'UTC',
      studentProfileId: students.A1.id,
      curatorProfileId: null,
      mentorProfileId: null,
    };

    const reqA1 = await requestsService.create(studentA1Actor, {
      categoryId: 'rcat-1',
      title: 'Check UCAS essay',
      targetRole: UserRole.CURATOR,
      requestType: StudentRequestType.ESSAY_REVIEW,
    });

    // Curator A sees it; Curator B and Mentor A do NOT
    expect((await meetingsService.getPersonalTasksWorkspace(curatorA, { source: 'STUDENT_REQUEST' })).items.map((i) => i.requestId)).toEqual([reqA1.id]);
    expect((await meetingsService.getPersonalTasksWorkspace(curatorB, { source: 'STUDENT_REQUEST' })).items).toHaveLength(0);
    expect((await meetingsService.getPersonalTasksWorkspace(mentorA, { source: 'STUDENT_REQUEST' })).items).toHaveLength(0);

    // Reassign Student A1 from Curator A to Curator B -> request disappears from Curator A and appears in Curator B!
    await studentsService.assignPrimaryCurator(adminActor, students.A1.id, {
      curatorId: curatorB.curatorProfileId!,
      reason: 'Workload balancing',
    });
    expect((await meetingsService.getPersonalTasksWorkspace(curatorA, { source: 'STUDENT_REQUEST' })).items).toHaveLength(0);
    expect((await meetingsService.getPersonalTasksWorkspace(curatorB, { source: 'STUDENT_REQUEST' })).items.map((i) => i.requestId)).toEqual([reqA1.id]);

    // Curator B approves request -> status syncs to COMPLETED without duplicating records
    await requestsService.review(curatorB, reqA1.id, {
      decision: StudentRequestReviewDecision.APPROVED,
      feedback: 'Approved by Curator B',
    });
    const curBReqTasks = await meetingsService.getPersonalTasksWorkspace(curatorB, { source: 'STUDENT_REQUEST' });
    expect(curBReqTasks.items).toHaveLength(1);
    expect(curBReqTasks.items[0].status).toBe(StaffTaskStatus.COMPLETED);
    expect(db.requests).toHaveLength(1); // Zero duplication!

    // =========================================================================
    // 6. MEETING FOLLOW-UP PRIVATE SYNC
    // =========================================================================
    const hwBefore = db.assignments.length;
    const notifBefore = db.notifications.length;
    const followUp = await meetingsService.createStaffTask(curatorA, {
      meetingId: db.meetings[0].id,
      title: 'Prepare university shortlist notes',
      description: 'Compare UK vs US deadlines',
    });
    expect(db.assignments.length).toBe(hwBefore); // Never becomes student homework
    expect(db.notifications.length).toBe(notifBefore); // Never notifies student

    // Edit from My Tasks -> Meeting view reflects exact same updated record
    await meetingsService.updateStaffTask(curatorA, followUp.task.id, {
      title: 'Prepare updated shortlist notes',
    });
    const meetingDetail: any = await meetingsService.findOne(curatorA, db.meetings[0].id);
    expect(meetingDetail.staffTasks).toHaveLength(1);
    expect(meetingDetail.staffTasks[0].title).toBe('Prepare updated shortlist notes');

    // Other staff / Admin cannot access Curator A's private meeting follow-up
    await expect(meetingsService.getStaffTaskById(curatorB, followUp.task.id)).rejects.toThrow(ForbiddenException);
    const adminMeetingDetail: any = await meetingsService.findOne(adminActor, db.meetings[0].id);
    expect(adminMeetingDetail.staffTasks).toEqual([]);

    // =========================================================================
    // 7. ADMIN CENTRALIZED MANAGEMENT PRESERVED & SEPARATE FROM PERSONAL WORKSPACE
    // =========================================================================
    const adminGlobal = await assignmentsService.findAll(adminActor, { page: 1, limit: 50, includeArchived: false });
    expect(adminGlobal.data).toHaveLength(7);
    expect(adminGlobal.summary.byRole?.CURATOR.total).toBe(4);
    expect(adminGlobal.summary.byRole?.MENTOR.total).toBe(3);

    const adminFilteredCurB = await assignmentsService.findAll(adminActor, {
      page: 1,
      limit: 50,
      includeArchived: false,
      curatorId: curatorB.curatorProfileId!,
    });
    expect(adminFilteredCurB.data.map((a) => a.id).sort()).toEqual([curB_B1.id, curB_B2.id].sort());

    const adminPersonalAssignments = await assignmentsService.findAll(
      adminActor,
      { page: 1, limit: 50, includeArchived: false },
      { personalOnly: true },
    );
    expect(adminPersonalAssignments.data).toHaveLength(0);

    // =========================================================================
    // 8. CACHE & SEQUENTIAL USER ISOLATION
    // =========================================================================
    const seqCurA = await assignmentsService.findAll(curatorA, { page: 1, limit: 20, includeArchived: false });
    const seqCurB = await assignmentsService.findAll(curatorB, { page: 1, limit: 20, includeArchived: false });
    // After A1 was reassigned to Curator B, Curator A sees ONLY A2; Curator B sees B1 & B2 (NOT Curator A's assignment!)
    expect(seqCurA.data.map((a) => a.id)).toEqual([curA_A2.id]);
    expect(seqCurB.data.map((a) => a.id).sort()).toEqual([curB_B1.id, curB_B2.id].sort());

    // Verify private no-store cache headers are applied on controller endpoints
    const assignHeaders = Reflect.getMetadata(
      '__headers__',
      AssignmentsController.prototype.findStudentWorkspace,
    );
    expect(assignHeaders).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, no-store, max-age=0' },
        { name: 'Vary', value: 'Cookie, Authorization' },
      ]),
    );
    const tasksHeaders = Reflect.getMetadata(
      '__headers__',
      MeetingsController.prototype.getPersonalTasksWorkspace,
    );
    expect(tasksHeaders).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, no-store, max-age=0' },
      ]),
    );
  });
});
