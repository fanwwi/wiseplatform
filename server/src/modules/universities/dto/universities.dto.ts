import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdmissionCycleStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { SortOrder } from '../../students/dto/list-students-query.dto';

export enum UniversitySortField {
  Name = 'name',
  Country = 'country',
  CreatedAt = 'createdAt',
}

export class ListUniversitiesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, country, city, or description' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: 'USA' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ description: 'Filter universities offering financial aid' })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === ''
      ? undefined
      : value === 'true' || value === true,
  )
  @IsBoolean()
  financialAidAvailable?: boolean;

  @ApiPropertyOptional({ enum: UniversitySortField, default: UniversitySortField.Name })
  @IsOptional()
  @IsEnum(UniversitySortField)
  sortBy: UniversitySortField = UniversitySortField.Name;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.Asc })
  @IsOptional()
  @IsEnum(SortOrder)
  sortOrder: SortOrder = SortOrder.Asc;
}

export class CreateUniversityDto {
  @ApiProperty({ example: 'Massachusetts Institute of Technology' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ example: 'USA' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  country!: string;

  @ApiPropertyOptional({ example: 'Cambridge, MA' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @ApiPropertyOptional({ example: 'https://www.mit.edu' })
  @IsOptional()
  @IsSafeHttpUrl()
  @MaxLength(500)
  website?: string;

  @ApiPropertyOptional({ example: 'Private research university renowned for engineering and CS.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({ example: 'Private Research' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  universityType?: string;

  @ApiPropertyOptional({ example: '$75 USD (fee waiver available)' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  applicationFee?: string;

  @ApiPropertyOptional({ example: '$61,990 / year (undergraduate)' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tuitionInfo?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  financialAidAvailable?: boolean;

  @ApiPropertyOptional({ example: 'Need-blind for international applicants; meets 100% demonstrated need.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  financialAidInfo?: string;

  @ApiPropertyOptional({ example: 'TOEFL 100+ or IELTS 7.5+ recommended' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  englishProficiencyReq?: string;

  @ApiPropertyOptional({ example: 'SAT or ACT required' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  standardizedTestPolicy?: string;

  @ApiPropertyOptional({
    example: { earlyAction: '2026-11-01', regularDecision: '2027-01-05' },
    description: 'Structured application deadlines by admission round',
  })
  @IsOptional()
  @IsObject()
  applicationDeadlines?: Record<string, unknown>;

  @ApiPropertyOptional({
    example: { essaysRequired: 5, teacherRecs: 2, counselorRec: true },
    description: 'Structured catalog admission requirements',
  })
  @IsOptional()
  @IsObject()
  admissionRequirements?: Record<string, unknown>;
}

export class UpdateUniversityDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsSafeHttpUrl()
  @MaxLength(500)
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  universityType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  applicationFee?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tuitionInfo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  financialAidAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  financialAidInfo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  englishProficiencyReq?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  standardizedTestPolicy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  applicationDeadlines?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  admissionRequirements?: Record<string, unknown>;
}

export class CreateUniversityProgramDto {
  @ApiProperty({ example: 'Course 6-3: Computer Science and Engineering' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({ example: 'Bachelor of Science' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  degreeLevel?: string;

  @ApiPropertyOptional({ example: 'Computer Science' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  major?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tuitionInfo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  admissionRequirements?: string;

  @ApiPropertyOptional({ example: '2027-01-05T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  applicationDeadlineAt?: string;
}

export class UpdateUniversityProgramDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  degreeLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  major?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  tuitionInfo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  admissionRequirements?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  applicationDeadlineAt?: string;
}

export class CreateAdmissionCycleDto {
  @ApiProperty({ example: '2028-2029' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ enum: AdmissionCycleStatus, default: AdmissionCycleStatus.ACTIVE })
  @IsOptional()
  @IsEnum(AdmissionCycleStatus)
  status?: AdmissionCycleStatus;

  @ApiPropertyOptional({ example: '2028-09-01T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @ApiPropertyOptional({ example: '2029-05-31T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string | null;

  @ApiPropertyOptional({ example: '2029-01-15T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string | null;

  @ApiPropertyOptional({ example: 'Main 2028-2029 international admissions cycle' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  setAsDefault?: boolean;
}

export class UpdateAdmissionCycleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ enum: AdmissionCycleStatus })
  @IsOptional()
  @IsEnum(AdmissionCycleStatus)
  status?: AdmissionCycleStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  deadlineAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}

export class ActivateAdmissionCycleDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  setAsDefault?: boolean;
}
