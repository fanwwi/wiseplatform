import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GoalStage, GoalStatus, PriorityLevel } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateMilestoneDto {
  @ApiProperty({ example: 'Complete Personal Statement outline with curator' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ example: 'Outline 3 key themes and verify word count.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: '2026-12-15T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateMilestoneDto {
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;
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
