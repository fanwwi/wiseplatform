import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ApplicationRequirementType,
  ApplicationStatus,
  ApplicationType,
  RequirementStatus,
} from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export enum ApplicationReadinessStatus {
  NOT_READY = 'NOT_READY',
  IN_PROGRESS = 'IN_PROGRESS',
  READY_FOR_REVIEW = 'READY_FOR_REVIEW',
  READY_TO_SUBMIT = 'READY_TO_SUBMIT',
}

export class CreateUniversityApplicationDto {
  @ApiProperty({ description: 'University UUID from shared university catalog' })
  @IsUUID()
  universityId!: string;

  @ApiPropertyOptional({ description: 'Optional UniversityProgram UUID' })
  @IsOptional()
  @IsUUID()
  programId?: string;

  @ApiPropertyOptional({ description: 'Optional AdmissionCycle UUID' })
  @IsOptional()
  @IsUUID()
  admissionCycleId?: string;

  @ApiPropertyOptional({ example: 'B.S. in Computer Science' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  intendedProgramName?: string;

  @ApiPropertyOptional({ example: 'Computer Science' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  major?: string;

  @ApiPropertyOptional({
    enum: ApplicationType,
    default: ApplicationType.REGULAR_DECISION,
  })
  @IsOptional()
  @IsEnum(ApplicationType)
  applicationType?: ApplicationType;

  @ApiPropertyOptional({ example: '2027-01-05T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({
    enum: ApplicationStatus,
    default: ApplicationStatus.RESEARCHING,
  })
  @IsOptional()
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;

  @ApiPropertyOptional({ description: 'Student-visible notes' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ description: 'Staff-only internal notes (hidden from Students)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string;
}

export class UpdateUniversityApplicationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  programId?: string;

  @ApiPropertyOptional({ description: 'Admin & Primary Curator only' })
  @IsOptional()
  @IsUUID()
  admissionCycleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  intendedProgramName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  major?: string;

  @ApiPropertyOptional({ enum: ApplicationType })
  @IsOptional()
  @IsEnum(ApplicationType)
  applicationType?: ApplicationType;

  @ApiPropertyOptional({ description: 'Admin & Primary Curator only' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ enum: ApplicationStatus })
  @IsOptional()
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;

  @ApiPropertyOptional({ description: 'Student-visible notes' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ description: 'Admin & Primary Curator only (hidden from Students)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  submittedAt?: string;
}

export class ReviewApplicationReadinessDto {
  @ApiProperty({ enum: ApplicationReadinessStatus })
  @IsEnum(ApplicationReadinessStatus)
  readinessStatus!: ApplicationReadinessStatus;

  @ApiPropertyOptional({ description: 'Optional staff internal readiness review note' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string;
}

export class CreateApplicationRequirementDto {
  @ApiProperty({ example: 'Official High School Transcript (Grades 9–11)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ example: 'Stamped English translation uploaded as PDF.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({
    enum: ApplicationRequirementType,
    example: ApplicationRequirementType.TRANSCRIPT,
  })
  @IsEnum(ApplicationRequirementType)
  requirementType!: ApplicationRequirementType;

  @ApiPropertyOptional({ example: '2026-12-20T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ description: 'Optional responsible user UUID' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @ApiPropertyOptional({ example: 'School Counselor / Student' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  responsibleName?: string;

  @ApiPropertyOptional({
    description: 'Optional existing student document UUID (attaching a document never auto-completes the requirement)',
  })
  @IsOptional()
  @IsUUID()
  documentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateApplicationRequirementDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: ApplicationRequirementType })
  @IsOptional()
  @IsEnum(ApplicationRequirementType)
  requirementType?: ApplicationRequirementType;

  @ApiPropertyOptional({
    enum: [RequirementStatus.PENDING, RequirementStatus.IN_PROGRESS, RequirementStatus.WAIVED],
    description: 'To complete a requirement, submit and have a Primary Curator/Admin approve via POST .../review',
  })
  @IsOptional()
  @IsEnum(RequirementStatus)
  status?: RequirementStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  responsibleName?: string;

  @ApiPropertyOptional({
    description: 'Attach student document UUID (never automatically marks requirement COMPLETED)',
  })
  @IsOptional()
  @IsUUID()
  documentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class SubmitRequirementDto {
  @ApiPropertyOptional({ description: 'Optional student document UUID to attach upon submission' })
  @IsOptional()
  @IsUUID()
  documentId?: string;

  @ApiPropertyOptional({ example: 'Uploaded final verified PDF; ready for curator review.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export enum RequirementReviewDecision {
  APPROVED = 'APPROVED',
  REVISION_REQUIRED = 'REVISION_REQUIRED',
}

export class SubmitCollegeListDto {
  @ApiPropertyOptional({ example: 'Ready for review — 8 target & reach schools.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class ReviewCollegeListDto {
  @ApiProperty({ enum: RequirementReviewDecision })
  @IsEnum(RequirementReviewDecision)
  decision!: RequirementReviewDecision;

  @ApiPropertyOptional({ example: 'Great balance of reach/match/safety schools!' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  feedback?: string;
}

export class ReviewRequirementDto {
  @ApiProperty({ enum: RequirementReviewDecision })
  @IsEnum(RequirementReviewDecision)
  decision!: RequirementReviewDecision;

  @ApiPropertyOptional({ example: 'Verified transcript seal and GPA conversion.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  feedback?: string;
}
