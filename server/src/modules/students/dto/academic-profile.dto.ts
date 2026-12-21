import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  StudentActivityCategory,
  TestType,
  VerificationStatus,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EXAM_RESULT_STATUSES } from '../../../common/utils/test-score.util';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';

export class UpdateAcademicProfileDto {
  @ApiPropertyOptional({ example: '3.92 / 4.0' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  gpa?: string;

  @ApiPropertyOptional({ example: '4.0 Unweighted Scale' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  gradingScale?: string;

  @ApiPropertyOptional({ example: '1510' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  satScore?: string;

  @ApiPropertyOptional({ example: '34' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  actScore?: string;

  @ApiPropertyOptional({ example: '8.0' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  ieltsScore?: string;

  @ApiPropertyOptional({ example: '112' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  toeflScore?: string;

  @ApiPropertyOptional({ type: [String], example: ['Computer Science', 'Mathematics'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  intendedMajors?: string[];

  @ApiPropertyOptional({ example: 'STEM honors track with strong Olympiad background.' })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  academicSummary?: string;
}

export class CreateSchoolDto {
  @ApiProperty({ example: 'Bishkek International STEM Lyceum' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'Bishkek, Kyrgyzstan' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  location?: string;

  @ApiPropertyOptional({ example: '2023 - 2027' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  years?: string;

  @ApiPropertyOptional({ example: 'National Honors + AP Track' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  curriculum?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;

  @ApiPropertyOptional({ example: '2023-09-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2027-06-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ example: '3.94 / 4.0' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  gpa?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateSchoolDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  years?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  curriculum?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCurrent?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  gpa?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateAcademicRecordDto {
  @ApiProperty({ example: 'Grade 11 Fall Semester' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  term!: string;

  @ApiPropertyOptional({ example: '2025-2026' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  academicYear?: string;

  @ApiProperty({ example: '3.94 / 4.0' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  gpa!: string;

  @ApiPropertyOptional({ example: '4.0 Unweighted Scale' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  gradingScale?: string;

  @ApiPropertyOptional({ example: 'Top 3%' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  classRank?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    enum: VerificationStatus,
    description: 'Admin & Primary Curator only; Students cannot verify records',
  })
  @IsOptional()
  @IsEnum(VerificationStatus)
  verificationStatus?: VerificationStatus;
}

export class UpdateAcademicRecordDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  term?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  academicYear?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  gpa?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  gradingScale?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  classRank?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    enum: VerificationStatus,
    description: 'Admin & Primary Curator only',
  })
  @IsOptional()
  @IsEnum(VerificationStatus)
  verificationStatus?: VerificationStatus;

  @ApiPropertyOptional({
    example: 'Updated after official school transcript release',
    description: 'Audit reason preserved in academic_record_history',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  changeReason?: string;
}

export class CreateTestScoreDto {
  @ApiPropertyOptional({ enum: TestType, example: TestType.OTHER, default: TestType.OTHER })
  @IsOptional()
  @IsEnum(TestType)
  testType?: TestType;

  @ApiProperty({ example: 'CSCA / Digital SAT / HSK Level 5' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ example: 'Language Proficiency' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  examCategory?: string | null;

  @ApiPropertyOptional({ example: '1510', description: 'Optional for PLANNED / REGISTERED / AWAITING_RESULTS exams' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  score?: string;

  @ApiPropertyOptional({ example: '1600' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  maxScore?: string | null;

  @ApiPropertyOptional({ example: 'Band Score / Numerical / Grade / Custom' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  scoreFormat?: string | null;

  @ApiPropertyOptional({
    example: { math: 780, readingWriting: 730 },
    description: 'Structured section breakdown JSON',
  })
  @IsOptional()
  @IsObject()
  sectionScores?: Record<string, unknown>;

  @ApiPropertyOptional({ example: '2026-05-14T00:00:00.000Z' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  testDate?: string | null;

  @ApiPropertyOptional({ example: '2026-04-01T00:00:00.000Z' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  registrationDate?: string | null;

  @ApiPropertyOptional({ enum: EXAM_RESULT_STATUSES, default: 'COMPLETED' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(EXAM_RESULT_STATUSES)
  resultStatus?: string;

  @ApiPropertyOptional({ example: 'https://studentscores.collegeboard.org/viewscore/12345' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsSafeHttpUrl()
  @MaxLength(1000)
  reportUrl?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsUUID('4')
  documentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    example: { targetScore: '7.5', testCenter: 'Bishkek British Council', registrationId: 'REG-1234' },
    description: 'Flexible additional examination metadata',
  })
  @IsOptional()
  @IsObject()
  additionalDetails?: Record<string, unknown> | null;

  @ApiPropertyOptional({
    description: 'Admin, Primary Curator, or assigned Mentor only',
  })
  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class UpdateTestScoreDto {
  @ApiPropertyOptional({ enum: TestType })
  @IsOptional()
  @IsEnum(TestType)
  testType?: TestType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  examCategory?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  score?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  maxScore?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  scoreFormat?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  sectionScores?: Record<string, unknown>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  testDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  registrationDate?: string | null;

  @ApiPropertyOptional({ enum: EXAM_RESULT_STATUSES })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(EXAM_RESULT_STATUSES)
  resultStatus?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : typeof value === 'string' ? value.trim() : value))
  @IsSafeHttpUrl()
  @MaxLength(1000)
  reportUrl?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsUUID('4')
  documentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsObject()
  additionalDetails?: Record<string, unknown> | null;

  @ApiPropertyOptional({ description: 'Admin, Primary Curator, or assigned Mentor only' })
  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class CreateStudentActivityDto {
  @ApiProperty({
    enum: StudentActivityCategory,
    example: StudentActivityCategory.AWARD_HONOR,
  })
  @IsEnum(StudentActivityCategory)
  category!: StudentActivityCategory;

  @ApiProperty({ example: 'National Informatics Olympiad — Silver Medal' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ example: 'Ministry of Education' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  organization?: string;

  @ApiPropertyOptional({ example: 'National Finalist' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  role?: string;

  @ApiPropertyOptional({ example: '2025 - 2026' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  period?: string;

  @ApiPropertyOptional({ example: 6, minimum: 0, maximum: 168 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(168)
  hoursPerWeek?: number;

  @ApiPropertyOptional({ example: 36, minimum: 0, maximum: 52 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(52)
  weeksPerYear?: number;

  @ApiPropertyOptional({ example: 'National' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  recognitionLevel?: string;

  @ApiPropertyOptional({ example: '2026-04-20T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  awardDate?: string;

  @ApiPropertyOptional({ example: 'Ranked 4th out of 380 finalists nationwide.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  impact?: string;

  @ApiPropertyOptional({ example: 'https://github.com/student/project' })
  @IsOptional()
  @IsSafeHttpUrl()
  @MaxLength(500)
  externalUrl?: string;
}

export class UpdateStudentActivityDto {
  @ApiPropertyOptional({ enum: StudentActivityCategory })
  @IsOptional()
  @IsEnum(StudentActivityCategory)
  category?: StudentActivityCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  organization?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  period?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 168 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(168)
  hoursPerWeek?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 52 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(0)
  @Max(52)
  weeksPerYear?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  recognitionLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  awardDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  impact?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsSafeHttpUrl()
  @MaxLength(500)
  externalUrl?: string;
}
