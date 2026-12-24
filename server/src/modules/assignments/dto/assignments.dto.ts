import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AssignmentStatus,
  GoalStage,
  PriorityLevel,
  ResourceVisibility,
  ReviewDecision,
} from '@prisma/client';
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

export class AssignmentExternalLinkDto {
  @ApiPropertyOptional({ example: 'Rubric & Essay Guidelines' })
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

export class ToggleChecklistItemDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isCompleted!: boolean;
}

export class CreateAssignmentCategoryDto {
  @ApiProperty({ example: 'Personal Statement', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class UpdateAssignmentCategoryDto {
  @ApiProperty({ example: 'College Essays', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export const ASSIGNMENT_TYPES = ['CORE', 'RECOMMENDED', 'CONDITIONAL'] as const;
export type AssignmentTemplateType = (typeof ASSIGNMENT_TYPES)[number];

export class ListAssignmentTemplatesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  subcategory?: string;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  educationLevel?: string;

  @ApiPropertyOptional({ enum: GoalStage })
  @IsOptional()
  @IsEnum(GoalStage)
  programStage?: GoalStage;

  @ApiPropertyOptional({ enum: ASSIGNMENT_TYPES })
  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  assignmentType?: AssignmentTemplateType;

  @ApiPropertyOptional({ enum: ResourceVisibility })
  @IsOptional()
  @IsEnum(ResourceVisibility)
  visibility?: ResourceVisibility;

  @ApiPropertyOptional({ enum: ['updatedAt', 'title', 'priority', 'defaultDays'] })
  @IsOptional()
  @IsIn(['updatedAt', 'title', 'priority', 'defaultDays'])
  sortBy?: 'updatedAt' | 'title' | 'priority' | 'defaultDays' = 'updatedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}

export class CreateAssignmentTemplateDto {
  @ApiProperty({ example: 'Common App Personal Statement Draft 1', maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  titleRu?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionRu?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  subcategory?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCountries?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  educationLevels?: string[];

  @ApiPropertyOptional({ enum: GoalStage })
  @IsOptional()
  @IsEnum(GoalStage)
  programStage?: GoalStage;

  @ApiPropertyOptional({ enum: ASSIGNMENT_TYPES, default: 'CORE' })
  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  assignmentType?: AssignmentTemplateType;

  @ApiPropertyOptional({ minimum: 5, maximum: 2000 })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(5)
  @Max(2000)
  estimatedMinutes?: number;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  submissionFormat?: string;

  @ApiPropertyOptional({ enum: ResourceVisibility, default: ResourceVisibility.PUBLISHED })
  @IsOptional()
  @IsEnum(ResourceVisibility)
  visibility?: ResourceVisibility;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  checklist?: string[];

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 365 })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(365)
  defaultDays?: number;
}

export class UpdateAssignmentTemplateDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  titleRu?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  descriptionRu?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  subcategory?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCountries?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  educationLevels?: string[];

  @ApiPropertyOptional({ enum: GoalStage })
  @IsOptional()
  @IsEnum(GoalStage)
  programStage?: GoalStage;

  @ApiPropertyOptional({ enum: ASSIGNMENT_TYPES })
  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  assignmentType?: AssignmentTemplateType;

  @ApiPropertyOptional({ minimum: 5, maximum: 2000 })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(5)
  @Max(2000)
  estimatedMinutes?: number;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  submissionFormat?: string;

  @ApiPropertyOptional({ enum: ResourceVisibility })
  @IsOptional()
  @IsEnum(ResourceVisibility)
  visibility?: ResourceVisibility;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  checklist?: string[];

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ minimum: 1, maximum: 365 })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === '' ? undefined : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(365)
  defaultDays?: number;
}

export const ASSIGNMENT_SORT_FIELDS = [
  'currentDeadlineAt',
  'createdAt',
  'updatedAt',
  'priority',
  'status',
  'title',
] as const;

export type AssignmentSortField = (typeof ASSIGNMENT_SORT_FIELDS)[number];

export class ListAssignmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: AssignmentStatus })
  @IsOptional()
  @IsEnum(AssignmentStatus)
  status?: AssignmentStatus;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ description: 'Admin filter by curator name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  curatorSearch?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filter by Mentor profile UUID' })
  @IsOptional()
  @IsUUID('4')
  mentorId?: string;

  @ApiPropertyOptional({ description: 'Admin filter by mentor name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  mentorSearch?: string;

  @ApiPropertyOptional({
    enum: ['ALL', 'CURATOR', 'MENTOR', 'ADMIN'],
    description: 'Filter by assignment creator/owner role tab (ALL, CURATOR, MENTOR, ADMIN)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'CURATOR', 'MENTOR', 'ADMIN'])
  ownerRole?: 'ALL' | 'CURATOR' | 'MENTOR' | 'ADMIN';

  @ApiPropertyOptional({
    enum: ['ALL', 'CURATOR', 'MENTOR', 'ADMIN'],
    description: 'Alias for ownerRole',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'CURATOR', 'MENTOR', 'ADMIN'])
  creatorRole?: 'ALL' | 'CURATOR' | 'MENTOR' | 'ADMIN';

  @ApiPropertyOptional({
    enum: ['ALL', 'MINE'],
    description: 'Staff convenience scope: ALL assigned students tasks vs MINE (owned/reviewable by caller)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'MINE'])
  scope?: 'ALL' | 'MINE';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  goalId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  milestoneId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional Meeting ID when this homework assignment originates from a meeting',
  })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  overdueOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter assignments with deadline on or after this date/datetime (ISO 8601 or YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString()
  deadlineFrom?: string;

  @ApiPropertyOptional({
    description: 'Filter assignments with deadline on or before this date/datetime (ISO 8601 or YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString()
  deadlineTo?: string;

  @ApiPropertyOptional({ enum: ASSIGNMENT_SORT_FIELDS, default: 'currentDeadlineAt' })
  @IsOptional()
  @IsIn(ASSIGNMENT_SORT_FIELDS)
  sortBy?: AssignmentSortField = 'currentDeadlineAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'asc';
}

export class InlineNewMilestoneDto {
  @ApiProperty({ format: 'uuid', description: 'Parent Goal UUID belonging to the target student' })
  @IsUUID('4')
  goalId!: string;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  dueAt?: string;
}

export class CreateStudentAssignmentDto {
  @ApiPropertyOptional({ maxLength: 200, description: 'Required unless templateId is provided' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  personalInstruction?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  submissionRequirements?: string;

  @ApiPropertyOptional({ type: [AssignmentExternalLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AssignmentExternalLinkDto)
  externalLinks?: AssignmentExternalLinkDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  checklist?: string[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  templateId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  goalId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  milestoneId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional Meeting ID when this homework assignment originates from a meeting',
  })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;

  @ApiPropertyOptional({
    type: InlineNewMilestoneDto,
    description: 'Create a new Milestone under a Goal and attach this assignment to it immediately',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineNewMilestoneDto)
  newMilestone?: InlineNewMilestoneDto;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiProperty({ format: 'date-time' })
  @IsDateString()
  deadlineAt!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowResubmission?: boolean;

  @ApiPropertyOptional({
    enum: ['CURATOR', 'MENTOR', 'ADMIN'],
    description: 'Explicit responsible/owner role for this assignment (Admin may assign to Curator or Mentor; Curator/Mentor must match their own role)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['CURATOR', 'MENTOR', 'ADMIN'])
  ownerRole?: 'CURATOR' | 'MENTOR' | 'ADMIN';
}

export class DistributeAssignmentTargetDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  studentId!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  personalInstruction?: string;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  goalId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  milestoneId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional Meeting ID when this homework assignment originates from a meeting',
  })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;

  @ApiPropertyOptional({ type: InlineNewMilestoneDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineNewMilestoneDto)
  newMilestone?: InlineNewMilestoneDto;
}

export class DistributeAssignmentDto {
  @ApiPropertyOptional({ enum: ['ALL', 'GROUPS', 'INDIVIDUAL'] })
  @IsOptional()
  @IsIn(['ALL', 'GROUPS', 'INDIVIDUAL'])
  mode?: 'ALL' | 'GROUPS' | 'INDIVIDUAL';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  templateId?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  personalInstruction?: string;

  @ApiPropertyOptional({ maxLength: 10000 })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  instructions?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  submissionRequirements?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  checklist?: string[];

  @ApiPropertyOptional({ type: [AssignmentExternalLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AssignmentExternalLinkDto)
  externalLinks?: AssignmentExternalLinkDto[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  goalId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  milestoneId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional Meeting ID when this homework assignment originates from a meeting',
  })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;

  @ApiPropertyOptional({
    type: InlineNewMilestoneDto,
    description: 'Create a new Milestone under a Goal and attach the distributed assignment to it (single-student assignment)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InlineNewMilestoneDto)
  newMilestone?: InlineNewMilestoneDto;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  defaultDeadlineAt?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowResubmission?: boolean;

  @ApiPropertyOptional({
    default: true,
    description: 'Skip students who already have an active duplicate assignment from the same template/title',
  })
  @IsOptional()
  @IsBoolean()
  skipDuplicates?: boolean;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  targetLabel?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  groupId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  subgroupId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  subgroupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  excludeStudentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  studentIds?: string[];

  @ApiPropertyOptional({ type: [DistributeAssignmentTargetDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DistributeAssignmentTargetDto)
  targets?: DistributeAssignmentTargetDto[];

  @ApiPropertyOptional({
    enum: ['CURATOR', 'MENTOR', 'ADMIN'],
    description: 'Explicit responsible/owner role for distributed assignments',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['CURATOR', 'MENTOR', 'ADMIN'])
  ownerRole?: 'CURATOR' | 'MENTOR' | 'ADMIN';
}

export class CreateAssignmentReviewDto {
  @ApiProperty({ enum: ReviewDecision })
  @IsEnum(ReviewDecision)
  decision!: ReviewDecision;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  feedback?: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Required reason when decision is NOT_ACCEPTED (rejection)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  rejectionReason?: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Optional audit reason recorded when an Admin overrides a Curator or Mentor assignment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  overrideReason?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  submissionId?: string;
}

export class ReassignAssignmentReviewerDto {
  @ApiProperty({ format: 'uuid', description: 'User ID of the new responsible reviewer' })
  @IsUUID('4')
  responsibleReviewerId!: string;

  @ApiProperty({ maxLength: 1000, description: 'Audit reason for reassigning review responsibility' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}

export class CreateReviewCommentDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  reviewId?: string;
}
