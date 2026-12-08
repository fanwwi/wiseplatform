import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SupportedLocale } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateStudentDto {
  @ApiProperty({ example: 'alex.morgan@student.wise.edu' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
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

  @ApiPropertyOptional({
    default: false,
    description:
      'Generate a strong random password immediately and activate the student account without invitation email',
  })
  @IsOptional()
  @IsBoolean()
  autoGeneratePassword?: boolean;

  @ApiPropertyOptional({
    minLength: 8,
    description:
      'Optional explicit password for immediate activation (strong random password generated if autoGeneratePassword=true)',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Automatically send invitation email upon creation (requires primaryCuratorId)',
  })
  @IsOptional()
  @IsBoolean()
  sendInvitation?: boolean;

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
