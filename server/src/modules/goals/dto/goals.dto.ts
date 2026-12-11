import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GoalStage, GoalStatus, PriorityLevel } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';

export class GoalMilestoneLinkDto {
  @ApiPropertyOptional({ example: 'Google Docs Outline' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiProperty({ example: 'https://docs.google.com/document/d/...' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  @IsSafeHttpUrl()
  url!: string;
}

export class CreateMilestoneAssignmentDto {
  @ApiProperty({ example: 'Draft Personal Statement Outline' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(3000)
  personalInstruction?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  submissionRequirements?: string;

  @ApiPropertyOptional({ type: [GoalMilestoneLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => GoalMilestoneLinkDto)
  externalLinks?: GoalMilestoneLinkDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  checklist?: string[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  templateId?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ example: '2026-12-18T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowResubmission?: boolean;
}

export class AttachMilestoneAssignmentsDto {
  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  existingAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  templateIds?: string[];

  @ApiPropertyOptional({ type: [CreateMilestoneAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateMilestoneAssignmentDto)
  newAssignments?: CreateMilestoneAssignmentDto[];
}

export class CreateMilestoneDto {
  @ApiProperty({ example: 'Complete Personal Statement outline with curator' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ example: 'Outline 3 key themes and verify word count.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;

  @ApiPropertyOptional({ example: '2026-12-15T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ type: [GoalMilestoneLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => GoalMilestoneLinkDto)
  links?: GoalMilestoneLinkDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  documentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  existingAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  templateIds?: string[];

  @ApiPropertyOptional({ type: [CreateMilestoneAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateMilestoneAssignmentDto)
  newAssignments?: CreateMilestoneAssignmentDto[];
}

export class UpdateMilestoneAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  id!: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(3000)
  personalInstruction?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  submissionRequirements?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ example: '2026-12-18T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  checklist?: string[];

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateMilestoneDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ type: [GoalMilestoneLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => GoalMilestoneLinkDto)
  links?: GoalMilestoneLinkDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  documentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  existingAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  templateIds?: string[];

  @ApiPropertyOptional({ type: [CreateMilestoneAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateMilestoneAssignmentDto)
  newAssignments?: CreateMilestoneAssignmentDto[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  detachAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  orderedAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [UpdateMilestoneAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => UpdateMilestoneAssignmentDto)
  assignmentEdits?: UpdateMilestoneAssignmentDto[];
}

export class SubmitMilestoneDto {
  @ApiPropertyOptional({ example: 'Completed all tasks and attached final draft links.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  submissionNote?: string;

  @ApiPropertyOptional({ type: [GoalMilestoneLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => GoalMilestoneLinkDto)
  links?: GoalMilestoneLinkDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  documentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  existingAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  templateIds?: string[];

  @ApiPropertyOptional({ type: [CreateMilestoneAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateMilestoneAssignmentDto)
  newAssignments?: CreateMilestoneAssignmentDto[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsUUID('4', { each: true })
  detachAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  orderedAssignmentIds?: string[];

  @ApiPropertyOptional({ type: [UpdateMilestoneAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => UpdateMilestoneAssignmentDto)
  assignmentEdits?: UpdateMilestoneAssignmentDto[];
}

export enum MilestoneReviewDecision {
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  NEEDS_REVISION = 'NEEDS_REVISION',
}

export class ReviewMilestoneDto {
  @ApiProperty({ enum: MilestoneReviewDecision, example: MilestoneReviewDecision.APPROVED })
  @IsEnum(MilestoneReviewDecision)
  decision!: MilestoneReviewDecision;

  @ApiPropertyOptional({ example: 'Well structured! Approved to proceed to next milestone.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(4000)
  feedback?: string;
}

export class CreateGoalDto {
  @ApiProperty({ example: 'Complete Common App Personal Statement & Capstone Portfolio' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ example: 'Draft, revise, and finalize core 650-word personal essay.' })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string;

  @ApiPropertyOptional({ example: 'Essays & Narrative' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ enum: GoalStage, default: GoalStage.DISCOVERY })
  @IsOptional()
  @IsEnum(GoalStage)
  stage?: GoalStage;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiProperty({ example: 25, minimum: 1, maximum: 100 })
  @Transform(({ value }) => Number(value))
  @IsNumber()
  @Min(1)
  @Max(100)
  weight!: number;

  @ApiPropertyOptional({ example: '2026-12-20T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  targetDate?: string;

  @ApiPropertyOptional({ example: 'Curator sign-off on final draft and GitHub portfolio.' })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  completionCriteria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requireSequential?: boolean;

  @ApiPropertyOptional({ type: [CreateMilestoneDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateMilestoneDto)
  milestones?: CreateMilestoneDto[];
}

export class UpdateGoalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ enum: GoalStage })
  @IsOptional()
  @IsEnum(GoalStage)
  stage?: GoalStage;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsNumber()
  @Min(1)
  @Max(100)
  weight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  targetDate?: string;

  @ApiPropertyOptional({
    enum: [
      GoalStatus.NOT_STARTED,
      GoalStatus.IN_PROGRESS,
      GoalStatus.READY_FOR_REVIEW,
      GoalStatus.ON_HOLD,
    ],
    description: 'To mark a goal COMPLETED/approved, use POST /goals/:goalId/review',
  })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  completionCriteria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireSequential?: boolean;

  @ApiPropertyOptional({
    description: 'Explanation for roadmap/goal change (stored in GoalHistory and visible to Admin)',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  changeReason?: string;
}

export class UpdateStudentGoalProgressDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100, example: 75 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @ApiPropertyOptional({ example: 'Finished v2 draft and uploaded to shared folder.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  studentProgressNote?: string;
}

export class SubmitGoalForReviewDto {
  @ApiPropertyOptional({ example: 'All milestones completed; ready for curator sign-off.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  studentProgressNote?: string;
}

export enum GoalReviewDecision {
  APPROVED = 'APPROVED',
  REVISION_REQUIRED = 'REVISION_REQUIRED',
}

export class ReviewGoalDto {
  @ApiProperty({ enum: GoalReviewDecision, example: GoalReviewDecision.APPROVED })
  @IsEnum(GoalReviewDecision)
  decision!: GoalReviewDecision;

  @ApiPropertyOptional({ example: 'Excellent progress; all completion criteria verified.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  feedback?: string;
}

export const GOAL_SORT_FIELDS = [
  'updatedAt',
  'createdAt',
  'targetDate',
  'title',
  'weight',
] as const;

export type GoalSortField = (typeof GOAL_SORT_FIELDS)[number];

export class ListGoalsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: GoalStatus })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @ApiPropertyOptional({ enum: GoalStage })
  @IsOptional()
  @IsEnum(GoalStage)
  stage?: GoalStage;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Admin filter by assigned curator' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ description: 'Admin search by curator name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  curatorSearch?: string;

  @ApiPropertyOptional({ enum: GOAL_SORT_FIELDS, default: 'updatedAt' })
  @IsOptional()
  @IsIn(GOAL_SORT_FIELDS)
  sortBy?: GoalSortField = 'updatedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}
