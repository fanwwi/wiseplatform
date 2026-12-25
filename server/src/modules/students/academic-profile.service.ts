import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, TestType, UserRole, VerificationStatus } from '@prisma/client';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OwnershipService } from '../../common/services/ownership.service';
import { validateStandardizedTestScore } from '../../common/utils/test-score.util';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleCalendarService } from '../google-calendar/google-calendar.service';
import {
  CreateAcademicRecordDto,
  CreateSchoolDto,
  CreateStudentActivityDto,
  CreateTestScoreDto,
  UpdateAcademicProfileDto,
  UpdateAcademicRecordDto,
  UpdateSchoolDto,
  UpdateStudentActivityDto,
  UpdateTestScoreDto,
} from './dto/academic-profile.dto';

const TEST_SCORE_INCLUDE = {
  document: {
    select: {
      id: true,
      title: true,
      sourceType: true,
      externalUrl: true,
      originalFileName: true,
      mimeType: true,
      fileSizeBytes: true,
      verificationStatus: true,
    },
  },
  createdBy: {
    select: { id: true, fullName: true, role: true },
  },
  verifiedBy: {
    select: { id: true, fullName: true, role: true },
  },
} as const;

@Injectable()
export class AcademicProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownershipService: OwnershipService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
  ) {}

  private async validateTestScoreDocument(
    tx: Prisma.TransactionClient,
    studentId: string,
    documentId: string | null | undefined,
  ) {
    if (!documentId) return;
    const doc = await tx.document.findFirst({
      where: { id: documentId, studentId, archivedAt: null },
      select: { id: true },
    });
    if (!doc) {
      throw new NotFoundException(
        `Document "${documentId}" not found for this student.`,
      );
    }
  }

  async getFullAcademicProfile(actor: AuthenticatedUser, studentId: string) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const student = await this.prisma.studentProfile.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        grade: true,
        graduationYear: true,
        major: true,
        academicProfile: true,
        schools: {
          where: { archivedAt: null },
          orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }, { createdAt: 'desc' }],
        },
        academicRecords: {
          where: { archivedAt: null },
          include: {
            history: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { createdAt: 'desc' },
        },
        testScores: {
          where: { archivedAt: null },
          include: TEST_SCORE_INCLUDE,
          orderBy: [{ testDate: 'desc' }, { createdAt: 'desc' }],
        },
        activities: {
          where: { archivedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!student) {
      throw new NotFoundException(`Student profile "${studentId}" not found.`);
    }

    return student;
  }

  async updateAcademicProfile(
    actor: AuthenticatedUser,
    studentId: string,
    dto: UpdateAcademicProfileDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    return this.prisma.$transaction(async (tx) => {
      const student = await tx.studentProfile.findUnique({
        where: { id: studentId },
        select: { id: true },
      });
      if (!student) {
        throw new NotFoundException(`Student profile "${studentId}" not found.`);
      }

      if (actor.role === UserRole.STUDENT) {
        if (dto.gpa !== undefined || dto.gradingScale !== undefined) {
          const verifiedGpaCount = await tx.academicRecord.count({
            where: {
              studentId,
              archivedAt: null,
              verificationStatus: VerificationStatus.VERIFIED,
            },
          });
          if (verifiedGpaCount > 0) {
            throw new ForbiddenException(
              'Verified academic GPA metrics cannot be overwritten directly; update an academic term record for re-verification.',
            );
          }
        }
        if (
          dto.satScore !== undefined ||
          dto.actScore !== undefined ||
          dto.ieltsScore !== undefined ||
          dto.toeflScore !== undefined
        ) {
          const verifiedTestCount = await tx.testScore.count({
            where: { studentId, archivedAt: null, isVerified: true },
          });
          if (verifiedTestCount > 0) {
            throw new ForbiddenException(
              'Verified standardized test summary scores cannot be overwritten directly; update the individual test score record for re-verification.',
            );
          }
        }
      }

      const updated = await tx.academicProfile.upsert({
        where: { studentId },
        update: {
          ...(dto.gpa !== undefined ? { gpa: dto.gpa } : {}),
          ...(dto.gradingScale !== undefined ? { gradingScale: dto.gradingScale } : {}),
          ...(dto.satScore !== undefined ? { satScore: dto.satScore } : {}),
          ...(dto.actScore !== undefined ? { actScore: dto.actScore } : {}),
          ...(dto.ieltsScore !== undefined ? { ieltsScore: dto.ieltsScore } : {}),
          ...(dto.toeflScore !== undefined ? { toeflScore: dto.toeflScore } : {}),
          ...(dto.intendedMajors !== undefined
            ? { intendedMajors: dto.intendedMajors }
            : {}),
          ...(dto.academicSummary !== undefined
            ? { academicSummary: dto.academicSummary }
            : {}),
        },
        create: {
          studentId,
          gpa: dto.gpa ?? null,
          gradingScale: dto.gradingScale ?? null,
          satScore: dto.satScore ?? null,
          actScore: dto.actScore ?? null,
          ieltsScore: dto.ieltsScore ?? null,
          toeflScore: dto.toeflScore ?? null,
          intendedMajors: dto.intendedMajors ?? [],
          academicSummary: dto.academicSummary ?? null,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'academic',
          actionType: 'ACADEMIC_PROFILE_UPDATED',
          actionDescription: `${actor.fullName} updated academic profile`,
          entityType: 'academic_profile',
          entityId: updated.id,
        },
      });

      return updated;
    });
  }

  // --- Schools & School History ---

  async addSchool(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateSchoolDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    return this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) {
        await tx.studentSchool.updateMany({
          where: { studentId, isCurrent: true, archivedAt: null },
          data: { isCurrent: false },
        });
      }

      const school = await tx.studentSchool.create({
        data: {
          studentId,
          name: dto.name.trim(),
          location: dto.location ?? null,
          years: dto.years ?? null,
          curriculum: dto.curriculum ?? null,
          isCurrent: Boolean(dto.isCurrent),
          startDate: dto.startDate ? new Date(dto.startDate) : null,
          endDate: dto.endDate ? new Date(dto.endDate) : null,
          gpa: dto.gpa ?? null,
          notes: dto.notes ?? null,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'academic',
          actionType: 'SCHOOL_ADDED',
          actionDescription: `${actor.fullName} added school "${school.name}"`,
          entityType: 'student_school',
          entityId: school.id,
        },
      });

      return school;
    });
  }

  async updateSchool(
    actor: AuthenticatedUser,
    studentId: string,
    schoolId: string,
    dto: UpdateSchoolDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.studentSchool.findFirst({
        where: { id: schoolId, studentId, archivedAt: null },
      });
      if (!existing) {
        throw new NotFoundException(`School "${schoolId}" not found.`);
      }

      if (dto.isCurrent) {
        await tx.studentSchool.updateMany({
          where: {
            studentId,
            isCurrent: true,
            archivedAt: null,
            id: { not: schoolId },
          },
          data: { isCurrent: false },
        });
      }

      return tx.studentSchool.update({
        where: { id: schoolId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.location !== undefined ? { location: dto.location } : {}),
          ...(dto.years !== undefined ? { years: dto.years } : {}),
          ...(dto.curriculum !== undefined ? { curriculum: dto.curriculum } : {}),
          ...(dto.isCurrent !== undefined ? { isCurrent: dto.isCurrent } : {}),
          ...(dto.startDate !== undefined ? { startDate: new Date(dto.startDate) } : {}),
          ...(dto.endDate !== undefined ? { endDate: new Date(dto.endDate) } : {}),
          ...(dto.gpa !== undefined ? { gpa: dto.gpa } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        },
      });
    });
  }

  async archiveSchool(
    actor: AuthenticatedUser,
    studentId: string,
    schoolId: string,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const existing = await this.prisma.studentSchool.findFirst({
      where: { id: schoolId, studentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`School "${schoolId}" not found.`);
    }

    return this.prisma.studentSchool.update({
      where: { id: schoolId },
      data: { archivedAt: new Date(), isCurrent: false },
    });
  }

  // --- Academic Records (with Historical Snapshot Preservation) ---

  async addAcademicRecord(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateAcademicRecordDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    if (
      actor.role === UserRole.STUDENT &&
      dto.verificationStatus !== undefined &&
      dto.verificationStatus !== VerificationStatus.PENDING
    ) {
      throw new ForbiddenException(
        'Students cannot modify verification status on academic records.',
      );
    }

    const status =
      actor.role === UserRole.STUDENT
        ? VerificationStatus.PENDING
        : (dto.verificationStatus ?? VerificationStatus.PENDING);

    return this.prisma.$transaction(async (tx) => {
      const record = await tx.academicRecord.create({
        data: {
          studentId,
          term: dto.term.trim(),
          academicYear: dto.academicYear ?? null,
          gpa: dto.gpa.trim(),
          gradingScale: dto.gradingScale ?? null,
          classRank: dto.classRank ?? null,
          notes: dto.notes ?? null,
          verificationStatus: status,
          verifiedById:
            status === VerificationStatus.VERIFIED ? actor.id : null,
          verifiedAt:
            status === VerificationStatus.VERIFIED ? new Date() : null,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'academic',
          actionType: 'ACADEMIC_RECORD_ADDED',
          actionDescription: `${actor.fullName} added academic record for "${record.term}"`,
          entityType: 'academic_record',
          entityId: record.id,
        },
      });

      return record;
    });
  }

  async updateAcademicRecord(
    actor: AuthenticatedUser,
    studentId: string,
    recordId: string,
    dto: UpdateAcademicRecordDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    if (
      actor.role === UserRole.STUDENT &&
      dto.verificationStatus !== undefined
    ) {
      throw new ForbiddenException(
        'Students cannot verify or change verification status of academic records.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.academicRecord.findFirst({
        where: { id: recordId, studentId, archivedAt: null },
      });
      if (!existing) {
        throw new NotFoundException(`Academic record "${recordId}" not found.`);
      }

      if (
        dto.verificationStatus === VerificationStatus.VERIFIED &&
        existing.verificationStatus === VerificationStatus.VERIFIED
      ) {
        throw new ConflictException(
          'This academic record has already been verified.',
        );
      }

      const studentModifiedVerified =
        actor.role === UserRole.STUDENT &&
        existing.verificationStatus === VerificationStatus.VERIFIED &&
        (dto.term !== undefined ||
          dto.academicYear !== undefined ||
          dto.gpa !== undefined ||
          dto.gradingScale !== undefined ||
          dto.classRank !== undefined);

      const nextVerificationStatus = studentModifiedVerified
        ? VerificationStatus.PENDING
        : (dto.verificationStatus ?? existing.verificationStatus);

      const now = new Date();
      let updated;
      if (dto.verificationStatus === VerificationStatus.VERIFIED) {
        const claimed = await tx.academicRecord.updateMany({
          where: {
            id: recordId,
            studentId,
            archivedAt: null,
            verificationStatus: { not: VerificationStatus.VERIFIED },
          },
          data: {
            ...(dto.term !== undefined ? { term: dto.term.trim() } : {}),
            ...(dto.academicYear !== undefined
              ? { academicYear: dto.academicYear }
              : {}),
            ...(dto.gpa !== undefined ? { gpa: dto.gpa.trim() } : {}),
            ...(dto.gradingScale !== undefined
              ? { gradingScale: dto.gradingScale }
              : {}),
            ...(dto.classRank !== undefined ? { classRank: dto.classRank } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
            verificationStatus: VerificationStatus.VERIFIED,
            verifiedById: actor.id,
            verifiedAt: now,
          },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            'This academic record has already been verified or is no longer active.',
          );
        }
        updated = await tx.academicRecord.findUniqueOrThrow({
          where: { id: recordId },
          include: {
            history: { orderBy: { createdAt: 'desc' } },
          },
        });
      } else {
        updated = await tx.academicRecord.update({
          where: { id: recordId },
          data: {
            ...(dto.term !== undefined ? { term: dto.term.trim() } : {}),
            ...(dto.academicYear !== undefined
              ? { academicYear: dto.academicYear }
              : {}),
            ...(dto.gpa !== undefined ? { gpa: dto.gpa.trim() } : {}),
            ...(dto.gradingScale !== undefined
              ? { gradingScale: dto.gradingScale }
              : {}),
            ...(dto.classRank !== undefined ? { classRank: dto.classRank } : {}),
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
            ...(dto.verificationStatus !== undefined || studentModifiedVerified
              ? {
                  verificationStatus: nextVerificationStatus,
                  verifiedById: null,
                  verifiedAt: null,
                }
              : {}),
          },
          include: {
            history: { orderBy: { createdAt: 'desc' } },
          },
        });
      }

      // Preserve previous academic record values only after successful transition
      await tx.academicRecordHistory.create({
        data: {
          recordId: existing.id,
          term: existing.term,
          academicYear: existing.academicYear,
          gpa: existing.gpa,
          gradingScale: existing.gradingScale,
          classRank: existing.classRank,
          verificationStatus: existing.verificationStatus,
          changedById: actor.id,
          changeReason: dto.changeReason ?? 'Academic record updated',
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'academic',
          actionType: 'ACADEMIC_RECORD_UPDATED',
          actionDescription: `${actor.fullName} updated academic record "${updated.term}"`,
          entityType: 'academic_record',
          entityId: updated.id,
        },
      });

      return updated;
    });
  }

  async getAcademicRecordHistory(
    actor: AuthenticatedUser,
    studentId: string,
    recordId: string,
  ) {
    await this.ownershipService.assertCanReadStudent(actor, studentId);

    const existing = await this.prisma.academicRecord.findFirst({
      where: { id: recordId, studentId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Academic record "${recordId}" not found.`);
    }

    return this.prisma.academicRecordHistory.findMany({
      where: { recordId },
      include: {
        changedBy: { select: { id: true, fullName: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async archiveAcademicRecord(
    actor: AuthenticatedUser,
    studentId: string,
    recordId: string,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const existing = await this.prisma.academicRecord.findFirst({
      where: { id: recordId, studentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Academic record "${recordId}" not found.`);
    }
    if (
      actor.role === UserRole.STUDENT &&
      existing.verificationStatus === VerificationStatus.VERIFIED
    ) {
      throw new ForbiddenException(
        'Verified academic records can only be archived by Admin, Primary Curator, or assigned Mentor.',
      );
    }

    return this.prisma.academicRecord.update({
      where: { id: recordId },
      data: { archivedAt: new Date() },
    });
  }

  // --- Flexible Examinations & Test Scores ---

  async addTestScore(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateTestScoreDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    if (actor.role === UserRole.STUDENT && dto.isVerified === true) {
      throw new ForbiddenException(
        'Students cannot self-verify examination scores.',
      );
    }

    const resolvedTestType = dto.testType ?? TestType.OTHER;
    const resolvedStatus = dto.resultStatus ?? 'COMPLETED';
    const resolvedScore = String(dto.score ?? '').trim();
    validateStandardizedTestScore(resolvedTestType, resolvedScore, {
      resultStatus: resolvedStatus,
    });

    const isVerified =
      actor.role === UserRole.STUDENT ? false : Boolean(dto.isVerified);

    const created = await this.prisma.$transaction(async (tx) => {
      await this.validateTestScoreDocument(tx, studentId, dto.documentId);

      const score = await tx.testScore.create({
        data: {
          studentId,
          testType: resolvedTestType,
          name: dto.name.trim(),
          examCategory: dto.examCategory ?? null,
          score: resolvedScore,
          maxScore: dto.maxScore ?? null,
          scoreFormat: dto.scoreFormat ?? null,
          sectionScores:
            dto.sectionScores !== undefined
              ? (dto.sectionScores as Prisma.InputJsonValue)
              : undefined,
          testDate: dto.testDate ? new Date(dto.testDate) : null,
          registrationDate: dto.registrationDate
            ? new Date(dto.registrationDate)
            : null,
          resultStatus: resolvedStatus,
          reportUrl: dto.reportUrl ?? null,
          documentId: dto.documentId ?? null,
          notes: dto.notes ?? null,
          additionalDetails:
            dto.additionalDetails !== undefined
              ? (dto.additionalDetails as Prisma.InputJsonValue)
              : undefined,
          createdById: actor.id,
          isVerified,
          verifiedById: isVerified ? actor.id : null,
          verifiedAt: isVerified ? new Date() : null,
        },
        include: TEST_SCORE_INCLUDE,
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'academic',
          actionType: 'TEST_SCORE_ADDED',
          actionDescription: `${actor.fullName} added examination "${score.name}"${score.score ? ` (${score.score})` : ` [${score.resultStatus}]`}`,
          entityType: 'test_score',
          entityId: score.id,
        },
      });

      if (actor.role === UserRole.ADMIN || actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
        await tx.studentProfile.update({
          where: { id: studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }

      return score;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);
    return created;
  }

  async updateTestScore(
    actor: AuthenticatedUser,
    studentId: string,
    testScoreId: string,
    dto: UpdateTestScoreDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    if (actor.role === UserRole.STUDENT && dto.isVerified !== undefined) {
      throw new ForbiddenException(
        'Students cannot modify verification status on examinations.',
      );
    }

    const existing = await this.prisma.testScore.findFirst({
      where: { id: testScoreId, studentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Test score "${testScoreId}" not found.`);
    }

    if (dto.isVerified === true && existing.isVerified) {
      throw new ConflictException('This test score has already been verified.');
    }

    const nextType = dto.testType ?? existing.testType;
    const nextStatus = dto.resultStatus ?? existing.resultStatus ?? 'COMPLETED';
    const nextScore = dto.score !== undefined ? dto.score : existing.score;
    validateStandardizedTestScore(nextType, nextScore, {
      resultStatus: nextStatus,
    });

    const studentModifiedVerifiedScore =
      actor.role === UserRole.STUDENT &&
      existing.isVerified &&
      (dto.testType !== undefined ||
        dto.name !== undefined ||
        dto.examCategory !== undefined ||
        dto.score !== undefined ||
        dto.maxScore !== undefined ||
        dto.scoreFormat !== undefined ||
        dto.sectionScores !== undefined ||
        dto.testDate !== undefined ||
        dto.resultStatus !== undefined);

    const commonFields: Prisma.TestScoreUpdateManyMutationInput = {
      ...(dto.testType !== undefined ? { testType: dto.testType } : {}),
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.examCategory !== undefined ? { examCategory: dto.examCategory } : {}),
      ...(dto.score !== undefined ? { score: dto.score.trim() } : {}),
      ...(dto.maxScore !== undefined ? { maxScore: dto.maxScore } : {}),
      ...(dto.scoreFormat !== undefined ? { scoreFormat: dto.scoreFormat } : {}),
      ...(dto.sectionScores !== undefined
        ? { sectionScores: dto.sectionScores as Prisma.InputJsonValue }
        : {}),
      ...(dto.testDate !== undefined
        ? { testDate: dto.testDate ? new Date(dto.testDate) : null }
        : {}),
      ...(dto.registrationDate !== undefined
        ? {
            registrationDate: dto.registrationDate
              ? new Date(dto.registrationDate)
              : null,
          }
        : {}),
      ...(dto.resultStatus !== undefined ? { resultStatus: dto.resultStatus } : {}),
      ...(dto.reportUrl !== undefined ? { reportUrl: dto.reportUrl } : {}),
      ...(dto.documentId !== undefined ? { documentId: dto.documentId } : {}),
      ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      ...(dto.additionalDetails !== undefined
        ? {
            additionalDetails:
              dto.additionalDetails === null
                ? Prisma.JsonNull
                : (dto.additionalDetails as Prisma.InputJsonValue),
          }
        : {}),
    };

    if (dto.isVerified === true) {
      const verified = await this.prisma.$transaction(async (tx) => {
        await this.validateTestScoreDocument(tx, studentId, dto.documentId);
        const claimed = await tx.testScore.updateMany({
          where: {
            id: testScoreId,
            studentId,
            archivedAt: null,
            isVerified: false,
          },
          data: {
            ...commonFields,
            isVerified: true,
            verifiedById: actor.id,
            verifiedAt: new Date(),
          },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            'This test score has already been verified or is no longer active.',
          );
        }
        await tx.activityLog.create({
          data: {
            actorUserId: actor.id,
            studentId,
            curatorId: actor.curatorProfileId ?? null,
            mentorId: actor.mentorProfileId ?? null,
            category: 'academic',
            actionType: 'TEST_SCORE_VERIFIED',
            actionDescription: `${actor.fullName} verified examination "${dto.name ?? existing.name}"`,
            entityType: 'test_score',
            entityId: testScoreId,
          },
        });
        if (actor.role === UserRole.ADMIN || actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
          await tx.studentProfile.update({
            where: { id: studentId },
            data: { lastCuratorActivityAt: new Date() },
          });
        }
        return tx.testScore.findUniqueOrThrow({
          where: { id: testScoreId },
          include: TEST_SCORE_INCLUDE,
        });
      });

      this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);
      return verified;
    }

    const updatedScore = await this.prisma.$transaction(async (tx) => {
      await this.validateTestScoreDocument(tx, studentId, dto.documentId);
      const updated = await tx.testScore.update({
        where: { id: testScoreId },
        data: {
          ...commonFields,
          ...(studentModifiedVerifiedScore
            ? {
                isVerified: false,
                verifiedById: null,
                verifiedAt: null,
              }
            : dto.isVerified !== undefined
              ? {
                  isVerified: dto.isVerified,
                  verifiedById: dto.isVerified ? actor.id : null,
                  verifiedAt: dto.isVerified ? new Date() : null,
                }
              : {}),
        },
        include: TEST_SCORE_INCLUDE,
      });
      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId ?? null,
          mentorId: actor.mentorProfileId ?? null,
          category: 'academic',
          actionType: 'TEST_SCORE_UPDATED',
          actionDescription: `${actor.fullName} updated examination "${updated.name}"`,
          entityType: 'test_score',
          entityId: updated.id,
        },
      });
      if (actor.role === UserRole.ADMIN || actor.role === UserRole.CURATOR || actor.role === UserRole.MENTOR) {
        await tx.studentProfile.update({
          where: { id: studentId },
          data: { lastCuratorActivityAt: new Date() },
        });
      }
      return updated;
    });

    this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);
    return updatedScore;
  }

  async archiveTestScore(
    actor: AuthenticatedUser,
    studentId: string,
    testScoreId: string,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const existing = await this.prisma.testScore.findFirst({
      where: { id: testScoreId, studentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Test score "${testScoreId}" not found.`);
    }
    if (actor.role === UserRole.STUDENT && existing.isVerified) {
      throw new ForbiddenException(
        'Verified examination scores can only be archived by Admin, Primary Curator, or assigned Mentor.',
      );
    }

    const archived = await this.prisma.testScore.update({
      where: { id: testScoreId },
      data: { archivedAt: new Date() },
    });
    this.googleCalendar?.triggerNonBlockingSyncForStudent(studentId);
    return archived;
  }

  // --- Extracurricular Activities, Honors, Awards & Achievements ---

  async addActivity(
    actor: AuthenticatedUser,
    studentId: string,
    dto: CreateStudentActivityDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    return this.prisma.$transaction(async (tx) => {
      const activity = await tx.studentActivity.create({
        data: {
          studentId,
          category: dto.category,
          title: dto.title.trim(),
          organization: dto.organization ?? null,
          role: dto.role ?? null,
          period: dto.period ?? null,
          hoursPerWeek: dto.hoursPerWeek ?? null,
          weeksPerYear: dto.weeksPerYear ?? null,
          recognitionLevel: dto.recognitionLevel ?? null,
          awardDate: dto.awardDate ? new Date(dto.awardDate) : null,
          impact: dto.impact ?? null,
          externalUrl: dto.externalUrl ?? null,
        },
      });

      await tx.activityLog.create({
        data: {
          actorUserId: actor.id,
          studentId,
          curatorId: actor.curatorProfileId,
          category: 'academic',
          actionType: 'STUDENT_ACTIVITY_ADDED',
          actionDescription: `${actor.fullName} added ${activity.category} "${activity.title}"`,
          entityType: 'student_activity',
          entityId: activity.id,
        },
      });

      return activity;
    });
  }

  async updateActivity(
    actor: AuthenticatedUser,
    studentId: string,
    activityId: string,
    dto: UpdateStudentActivityDto,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const existing = await this.prisma.studentActivity.findFirst({
      where: { id: activityId, studentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Activity "${activityId}" not found.`);
    }

    return this.prisma.studentActivity.update({
      where: { id: activityId },
      data: {
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.organization !== undefined
          ? { organization: dto.organization }
          : {}),
        ...(dto.role !== undefined ? { role: dto.role } : {}),
        ...(dto.period !== undefined ? { period: dto.period } : {}),
        ...(dto.hoursPerWeek !== undefined
          ? { hoursPerWeek: dto.hoursPerWeek }
          : {}),
        ...(dto.weeksPerYear !== undefined
          ? { weeksPerYear: dto.weeksPerYear }
          : {}),
        ...(dto.recognitionLevel !== undefined
          ? { recognitionLevel: dto.recognitionLevel }
          : {}),
        ...(dto.awardDate !== undefined
          ? { awardDate: new Date(dto.awardDate) }
          : {}),
        ...(dto.impact !== undefined ? { impact: dto.impact } : {}),
        ...(dto.externalUrl !== undefined ? { externalUrl: dto.externalUrl } : {}),
      },
    });
  }

  async archiveActivity(
    actor: AuthenticatedUser,
    studentId: string,
    activityId: string,
  ) {
    await this.ownershipService.assertCanWriteStudent(actor, studentId, true);

    const existing = await this.prisma.studentActivity.findFirst({
      where: { id: activityId, studentId, archivedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Activity "${activityId}" not found.`);
    }

    return this.prisma.studentActivity.update({
      where: { id: activityId },
      data: { archivedAt: new Date() },
    });
  }
}
