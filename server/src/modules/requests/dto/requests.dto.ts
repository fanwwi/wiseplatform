import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StudentRequestStatus, StudentRequestType, UserRole } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';

export class StudentRequestLinkDto {
  @ApiPropertyOptional({ example: 'Google Docs Essay Draft' })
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

export enum StudentRequestReviewDecision {
  APPROVED = 'APPROVED',
  REVISION_REQUIRED = 'REVISION_REQUIRED',
}

export class ListStudentRequestCategoriesQueryDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeArchived?: boolean;
}

export class CreateStudentRequestCategoryDto {
  @ApiProperty({ example: 'Documents' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameEn!: string;

  @ApiProperty({ example: 'Документы' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameRu!: string;

  @ApiPropertyOptional({ example: 'Official transcripts, essays, and document reviews.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ example: 'Транскрипты, эссе и проверка документов.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  descriptionRu?: string;

  @ApiPropertyOptional({ example: '#2563eb' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^#[0-9a-fA-F]{3,8}$/, {
    message: 'Color must be a valid hex color (e.g., #2563eb).',
  })
  color?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateStudentRequestCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameEn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameRu?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  descriptionRu?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^#[0-9a-fA-F]{3,8}$/, {
    message: 'Color must be a valid hex color (e.g., #2563eb).',
  })
  color?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class ListStudentRequestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ enum: StudentRequestStatus })
  @IsOptional()
  @IsEnum(StudentRequestStatus)
  status?: StudentRequestStatus;

  @ApiPropertyOptional({ enum: StudentRequestType })
  @IsOptional()
  @IsEnum(StudentRequestType)
  requestType?: StudentRequestType;

  @ApiPropertyOptional({ enum: [UserRole.CURATOR, UserRole.MENTOR], description: 'Filter requests targeted to Curator or Mentor' })
  @IsOptional()
  @IsEnum(UserRole)
  targetRole?: UserRole;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class CreateStudentRequestDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Target student profile UUID (required when created by Admin/Curator; ignored for Student)',
  })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiProperty({ format: 'uuid', description: 'Student request category UUID' })
  @IsUUID('4')
  categoryId!: string;

  @ApiProperty({ example: 'Please review my Common App essay draft v2' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(220)
  title!: string;

  @ApiPropertyOptional({
    enum: StudentRequestType,
    default: StudentRequestType.GENERAL,
  })
  @IsOptional()
  @IsEnum(StudentRequestType)
  requestType?: StudentRequestType;

  @ApiPropertyOptional({ example: 'Focus on the conclusion and word count (currently 645 words).' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({
    enum: [UserRole.CURATOR, UserRole.MENTOR],
    description: 'Target staff role (CURATOR or MENTOR). Omit to notify both assigned Curator and Mentor.',
  })
  @IsOptional()
  @IsEnum(UserRole)
  targetRole?: UserRole;

  @ApiPropertyOptional({ example: '2026-12-18T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ type: [StudentRequestLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => StudentRequestLinkDto)
  links?: StudentRequestLinkDto[];
}

export class ResubmitStudentRequestDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ example: 'Updated essay draft based on your feedback.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ example: '2026-12-20T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ type: [StudentRequestLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => StudentRequestLinkDto)
  links?: StudentRequestLinkDto[];
}

export class ReviewStudentRequestDto {
  @ApiProperty({ enum: StudentRequestReviewDecision })
  @IsEnum(StudentRequestReviewDecision)
  decision!: StudentRequestReviewDecision;

  @ApiPropertyOptional({ example: 'Strong narrative arc! Tighten paragraph 3 before final submission.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(4000)
  feedback?: string;
}

export class ReassignStudentRequestDto {
  @ApiProperty({
    enum: [UserRole.CURATOR, UserRole.MENTOR],
    description: 'Target staff role (CURATOR or MENTOR) to own this Student Request',
  })
  @IsEnum(UserRole)
  targetRole!: UserRole;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Target CuratorProfile UUID (required when targetRole is CURATOR)',
  })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Target MentorProfile UUID (required when targetRole is MENTOR)',
  })
  @IsOptional()
  @IsUUID('4')
  mentorId?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  reason?: string;
}
