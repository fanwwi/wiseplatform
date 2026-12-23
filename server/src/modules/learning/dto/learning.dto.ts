import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LearningModuleAccessMode, LessonAccessMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';

export enum VideoCompletionSource {
  PLAYER_ENDED = 'PLAYER_ENDED',
  STUDENT_CONFIRMED = 'STUDENT_CONFIRMED',
}

export class CreateLearningModuleDto {
  @ApiProperty({ example: 'Phase 1: Admissions Foundations' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({
    enum: LearningModuleAccessMode,
    description:
      'Explicit access mode required on creation: ALL_STUDENTS or RESTRICTED.',
  })
  @IsEnum(LearningModuleAccessMode)
  accessMode!: LearningModuleAccessMode;

  @ApiPropertyOptional({
    type: [String],
    description: 'Allowed main group IDs (when accessMode is RESTRICTED)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Allowed subgroup IDs (when accessMode is RESTRICTED)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  subgroupIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Allowed individual student profile IDs (when accessMode is RESTRICTED)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  studentIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Individually denied student profile IDs (overrides group or ALL_STUDENTS)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  deniedStudentIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Staff user IDs (CURATOR / MENTOR) explicitly granted access (Admin only)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  staffUserIds?: string[];
}

export class UpdateLearningModuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;

  @ApiPropertyOptional({ enum: LearningModuleAccessMode })
  @IsOptional()
  @IsEnum(LearningModuleAccessMode)
  accessMode?: LearningModuleAccessMode;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  subgroupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  studentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  deniedStudentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  staffUserIds?: string[];
}

export class CreateLearningStageDto {
  @ApiProperty()
  @IsUUID()
  moduleId!: string;

  @ApiProperty({ example: 'Stage 1: University Research' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateLearningStageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;

  @ApiPropertyOptional({ enum: LessonAccessMode })
  @IsOptional()
  @IsEnum(LessonAccessMode)
  accessMode?: LessonAccessMode;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  subgroupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  studentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  deniedStudentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  staffUserIds?: string[];
}

export class LessonVideoInputDto {
  @ApiPropertyOptional({
    description: 'Existing LessonVideo ID to preserve stable IDs and student progress on edit',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiPropertyOptional({ example: 'Part 1: Introduction' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({ example: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })
  @IsString()
  @MinLength(8)
  @MaxLength(1000)
  @IsSafeHttpUrl({
    message: 'externalVideoUrl must be a valid http:// or https:// external video link',
  })
  externalVideoUrl!: string;

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(600)
  durationMinutes?: number | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateVideoLessonDto {
  @ApiProperty()
  @IsUUID()
  stageId!: string;

  @ApiProperty({ example: 'How to Build a Balanced University Shortlist' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({
    example: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    description: 'Legacy single-video URL (optional when videos[] is provided)',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(1000)
  @IsSafeHttpUrl({
    message: 'externalVideoUrl must be a valid http:// or https:// external video link',
  })
  externalVideoUrl?: string;

  @ApiPropertyOptional({
    type: [LessonVideoInputDto],
    description: 'Ordered list of sequential video parts inside this lesson',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => LessonVideoInputDto)
  videos?: LessonVideoInputDto[];

  @ApiPropertyOptional({ example: 15 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(600)
  durationMinutes?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: LessonAccessMode, default: LessonAccessMode.INHERIT_MODULE })
  @IsOptional()
  @IsEnum(LessonAccessMode)
  accessMode?: LessonAccessMode;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  subgroupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  studentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  deniedStudentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  staffUserIds?: string[];
}

export class UpdateVideoLessonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(1000)
  @IsSafeHttpUrl({
    message: 'externalVideoUrl must be a valid http:// or https:// external video link',
  })
  externalVideoUrl?: string;

  @ApiPropertyOptional({
    type: [LessonVideoInputDto],
    description: 'Ordered video parts (preserves existing IDs and progress records)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => LessonVideoInputDto)
  videos?: LessonVideoInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(600)
  durationMinutes?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;

  @ApiPropertyOptional({ enum: LessonAccessMode })
  @IsOptional()
  @IsEnum(LessonAccessMode)
  accessMode?: LessonAccessMode;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  subgroupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  studentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsUUID('4', { each: true })
  deniedStudentIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  staffUserIds?: string[];
}

export class ReorderLearningItemsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  orderedIds!: string[];
}

export class QuizQuestionInputDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  prompt!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(8)
  @IsString({ each: true })
  options!: string[];

  @ApiProperty({ example: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(7)
  correctOptionIndex!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  explanation?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpsertLessonQuizDto {
  @ApiProperty({ example: 'Lesson Comprehension Check' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({ default: 70 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  passingScorePercent?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  maxAttempts?: number | null;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  retryCooldownMinutes?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiProperty({ type: [QuizQuestionInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuizQuestionInputDto)
  questions!: QuizQuestionInputDto[];
}

export class WatchLessonProgressDto {
  @ApiPropertyOptional({
    description: 'Specific LessonVideo ID being watched/completed',
  })
  @IsOptional()
  @IsUUID()
  videoId?: string;

  @ApiPropertyOptional({ example: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(86400)
  watchedSeconds?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  markCompleted?: boolean;

  @ApiPropertyOptional({ enum: VideoCompletionSource })
  @IsOptional()
  @IsEnum(VideoCompletionSource)
  completionSource?: VideoCompletionSource;
}

export class RequestVideoPlaybackDto {
  @ApiPropertyOptional({
    description:
      'Specific LessonVideo ID to authorize for playback (defaults to the first unlocked part in the lesson)',
  })
  @IsOptional()
  @IsUUID()
  videoId?: string;
}

export class SubmitQuizAttemptDto {
  @ApiProperty({ type: [Number], example: [0, 2, 1] })
  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(0, { each: true })
  answers!: number[];
}

export enum LearningReportStatusFilter {
  NOT_STARTED = 'NOT_STARTED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  FALLING_BEHIND = 'FALLING_BEHIND',
  NO_ACCESS = 'NO_ACCESS',
}

export class LearningReportsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  stageId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  curatorId?: string;

  @ApiPropertyOptional({ enum: LearningReportStatusFilter })
  @IsOptional()
  @IsEnum(LearningReportStatusFilter)
  status?: LearningReportStatusFilter;
}

export enum StudentLearningAccessAction {
  ALLOW = 'ALLOW',
  DENY = 'DENY',
  INHERIT = 'INHERIT',
}

export class SetStudentLearningAccessDto {
  @ApiProperty({
    enum: StudentLearningAccessAction,
    description:
      'ALLOW grants individual access, DENY explicitly revokes/blocks access, INHERIT removes individual override to fall back to group/module defaults.',
  })
  @IsEnum(StudentLearningAccessAction)
  action!: StudentLearningAccessAction;
}

export class UpdateGroupLearningAccessDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Learning module IDs accessible to this group',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  moduleIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Video lesson IDs explicitly accessible to this group',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2000)
  @IsUUID('4', { each: true })
  lessonIds?: string[];
}

export class UpdateStaffLearningAccessDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      'Combined list of Curator and Mentor user IDs explicitly granted access to this module, stage, or lesson',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  staffUserIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Optional list of Curator user IDs (merged with staffUserIds if provided)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  curatorUserIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Optional list of Mentor user IDs (merged with staffUserIds if provided)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  mentorUserIds?: string[];
}

export class ListModulesQueryDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  archivedOnly?: boolean;
}

export enum SubtitleSourceFormat {
  SRT = 'SRT',
  VTT = 'VTT',
}

export class ListSubtitlesQueryDto {
  @ApiPropertyOptional({ description: 'Filter subtitles for a specific LessonVideo ID' })
  @IsOptional()
  @IsUUID()
  videoId?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Include full WebVTT content in list response',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeContent?: boolean;
}

export class CreateVideoSubtitleDto {
  @ApiPropertyOptional({ description: 'Specific LessonVideo ID (defaults to first video part)' })
  @IsOptional()
  @IsUUID()
  videoId?: string;

  @ApiProperty({ example: 'en', description: 'ISO language code (e.g., en, ru, ky)' })
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  languageCode!: string;

  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  languageLabel?: string;

  @ApiPropertyOptional({ enum: SubtitleSourceFormat })
  @IsOptional()
  @IsEnum(SubtitleSourceFormat)
  sourceFormat?: SubtitleSourceFormat;

  @ApiProperty({ description: 'Raw SRT or WebVTT subtitle content' })
  @IsString()
  @MinLength(10)
  @MaxLength(1048576)
  content!: string;

  @ApiPropertyOptional({ example: 'lesson-en.vtt' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  originalFileName?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'If true, replaces an existing track with the same languageCode for this video',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  replaceExisting?: boolean;
}

export class UploadVideoSubtitleDto {
  @ApiPropertyOptional({ description: 'Specific LessonVideo ID (defaults to first video part)' })
  @IsOptional()
  @IsUUID()
  videoId?: string;

  @ApiProperty({ example: 'en' })
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  languageCode!: string;

  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  languageLabel?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  replaceExisting?: boolean;
}

export class UpdateVideoSubtitleDto {
  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  languageCode?: string;

  @ApiPropertyOptional({ example: 'English' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  languageLabel?: string;

  @ApiPropertyOptional({ enum: SubtitleSourceFormat })
  @IsOptional()
  @IsEnum(SubtitleSourceFormat)
  sourceFormat?: SubtitleSourceFormat;

  @ApiPropertyOptional({ description: 'Updated SRT or WebVTT subtitle content' })
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(1048576)
  content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  originalFileName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isDefault?: boolean;
}

export class SetStaffMemberModuleAccessDto {
  @ApiProperty({
    type: [String],
    description: 'Complete list of learning module IDs this Curator or Mentor is authorized to access',
  })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  moduleIds!: string[];
}

export enum BulkStaffAccessMode {
  SET = 'SET',
  GRANT = 'GRANT',
  REVOKE = 'REVOKE',
}

export class BulkStaffModuleAccessDto {
  @ApiProperty({
    type: [String],
    description: 'Curator and/or Mentor user IDs to update',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  staffUserIds!: string[];

  @ApiProperty({
    type: [String],
    description: 'Learning module IDs to set, grant, or revoke',
  })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  moduleIds!: string[];

  @ApiPropertyOptional({ enum: BulkStaffAccessMode, default: BulkStaffAccessMode.SET })
  @IsOptional()
  @IsEnum(BulkStaffAccessMode)
  mode?: BulkStaffAccessMode;
}
