import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StudentRequestStatus, StudentRequestType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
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

export class ListStudentRequestsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ enum: StudentRequestStatus })
  @IsOptional()
  @IsEnum(StudentRequestStatus)
  status?: StudentRequestStatus;

  @ApiPropertyOptional({ enum: StudentRequestType })
  @IsOptional()
  @IsEnum(StudentRequestType)
  requestType?: StudentRequestType;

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

  @ApiProperty({ example: 'Please review my Common App essay draft v2' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(220)
  title!: string;

  @ApiPropertyOptional({
    enum: StudentRequestType,
    default: StudentRequestType.ESSAY_REVIEW,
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

  @ApiPropertyOptional({ example: '2026-12-18T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  documentIds?: string[];

  @ApiPropertyOptional({ type: [StudentRequestLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => StudentRequestLinkDto)
  links?: StudentRequestLinkDto[];
}

export class ResubmitStudentRequestDto {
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

  @ApiPropertyOptional({ type: [String], format: 'uuid' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  documentIds?: string[];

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
