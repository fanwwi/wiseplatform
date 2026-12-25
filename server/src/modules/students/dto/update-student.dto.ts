import { ApiPropertyOptional } from '@nestjs/swagger';
import { StudentStatus, SupportedLocale } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsSafeHttpUrl, IsSafePhotoUrl } from '../../../common/validators/safe-url.validator';
import {
  normalizePhoneInput,
  PARENT_PHONE_REGEX,
} from '../../../common/utils/phone.util';
import { GROUP_COLOR_PALETTE, GroupColorKey } from './groups.dto';

export class UpdateStudentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => normalizePhoneInput(value, undefined))
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsSafePhotoUrl()
  @MaxLength(500)
  photoUrl?: string;

  @ApiPropertyOptional({ enum: SupportedLocale })
  @IsOptional()
  @IsEnum(SupportedLocale)
  locale?: SupportedLocale;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetCountry?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCountries?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  major?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  grade?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt()
  @Min(2020)
  @Max(2040)
  graduationYear?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  programStartDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  programEndDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  @IsDateString()
  endDate?: string | null;

  @ApiPropertyOptional({ description: 'Admin & Primary Curator only' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  citizenship?: string;

  @ApiPropertyOptional({ type: [String], description: 'Admin & Primary Curator only' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  citizenships?: string[];

  @ApiPropertyOptional({ nullable: true, description: 'Admin & Primary Curator only' })
  @IsOptional()
  @Transform(({ value }) => normalizePhoneInput(value, null))
  @Matches(PARENT_PHONE_REGEX, {
    message: 'parentPhone must be a valid phone number (7 to 20 digits).',
  })
  @MaxLength(40)
  parentPhone?: string | null;

  @ApiPropertyOptional({ description: 'Admin only' })
  @IsOptional()
  @IsUUID()
  admissionCycleId?: string;

  @ApiPropertyOptional({ description: 'Admin only' })
  @IsOptional()
  @IsUUID()
  groupId?: string;

  @ApiPropertyOptional({ enum: StudentStatus, description: 'Admin only' })
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @ApiPropertyOptional({
    enum: GROUP_COLOR_PALETTE,
    nullable: true,
    description: 'Admin & Primary Curator only — student color tag (pass null to clear)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null
      ? null
      : typeof value === 'string'
        ? value.trim().toUpperCase()
        : value,
  )
  @IsIn(GROUP_COLOR_PALETTE)
  colorTag?: GroupColorKey | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Admin & Primary Curator only — external student Roadmap URL (http:// or https://; pass null or empty string to remove)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }
    return value;
  })
  @IsSafeHttpUrl()
  @MaxLength(2000)
  roadmapUrl?: string | null;

  @ApiPropertyOptional({ description: 'Admin & Primary Curator only' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  attentionReason?: string;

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
  @MaxLength(30)
  satScore?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  ieltsScore?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  toeflScore?: string;
}
