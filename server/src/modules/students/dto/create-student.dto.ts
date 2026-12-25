import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SupportedLocale } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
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
  MinLength,
} from 'class-validator';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';
import {
  normalizePhoneInput,
  PARENT_PHONE_REGEX,
} from '../../../common/utils/phone.util';
import { GROUP_COLOR_PALETTE, GroupColorKey } from './groups.dto';

export class CreateStudentDto {
  @ApiProperty({ example: 'alex.morgan@student.wise.edu' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiPropertyOptional({ example: 'Alex Morgan' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullName?: string;

  @ApiPropertyOptional({ example: 'Alex' })
  @IsOptional()
  @IsString()
  @MaxLength(75)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Morgan' })
  @IsOptional()
  @IsString()
  @MaxLength(75)
  lastName?: string;

  @ApiPropertyOptional({ example: '+996 700 412 890' })
  @IsOptional()
  @Transform(({ value }) => normalizePhoneInput(value, undefined))
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({ enum: SupportedLocale, default: SupportedLocale.EN })
  @IsOptional()
  @IsEnum(SupportedLocale)
  locale?: SupportedLocale;

  @ApiPropertyOptional({ example: 'Asia/Bishkek', default: 'UTC' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ example: 'Kyrgyzstan' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional({ example: 'Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ example: 'United States' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetCountry?: string;

  @ApiPropertyOptional({ type: [String], example: ['United States', 'Canada'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetCountries?: string[];

  @ApiPropertyOptional({ example: 'Computer Science' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  major?: string;

  @ApiPropertyOptional({ example: 'Grade 11' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  grade?: string;

  @ApiPropertyOptional({ example: 2027 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsInt()
  @Min(2020)
  @Max(2040)
  graduationYear?: number;

  @ApiPropertyOptional({ example: '2026-09-12T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  programStartDate?: string;

  @ApiPropertyOptional({ example: '2026-09-12T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2027-06-30T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  programEndDate?: string;

  @ApiPropertyOptional({ example: '2027-06-30T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ example: 'Kyrgyzstan' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  citizenship?: string;

  @ApiPropertyOptional({ type: [String], example: ['Kyrgyzstan', 'Kazakhstan'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  citizenships?: string[];

  @ApiPropertyOptional({ example: '+996 555 123 456' })
  @IsOptional()
  @Transform(({ value }) => normalizePhoneInput(value, undefined))
  @Matches(PARENT_PHONE_REGEX, {
    message: 'parentPhone must be a valid phone number (7 to 20 digits).',
  })
  @MaxLength(40)
  parentPhone?: string;

  @ApiPropertyOptional({ description: 'Admission cycle UUID' })
  @IsOptional()
  @IsUUID()
  admissionCycleId?: string;

  @ApiPropertyOptional({ description: 'Initial student group UUID' })
  @IsOptional()
  @IsUUID()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Initial Primary Curator profile UUID' })
  @IsOptional()
  @IsUUID()
  primaryCuratorId?: string;

  @ApiPropertyOptional({ description: 'Initial Mentor profile UUID' })
  @IsOptional()
  @IsUUID()
  mentorId?: string;

  @ApiPropertyOptional({
    default: true,
    description:
      'Generate a strong random password immediately and activate the student account',
  })
  @IsOptional()
  @IsBoolean()
  autoGeneratePassword?: boolean;

  @ApiPropertyOptional({
    minLength: 8,
    description:
      'Optional explicit password for immediate activation (strong random password generated if omitted)',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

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

  @ApiPropertyOptional({ example: '1490' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  satScore?: string;

  @ApiPropertyOptional({ example: '7.5' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  ieltsScore?: string;

  @ApiPropertyOptional({ example: '108' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  toeflScore?: string;

  @ApiPropertyOptional({
    enum: GROUP_COLOR_PALETTE,
    nullable: true,
    description: 'Internal staff color tag for student categorization',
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
    description: 'Optional external student Roadmap URL (http:// or https://)',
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  attentionReason?: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Initial internal note attached to the student profile upon onboarding',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  initialNote?: string;
}
