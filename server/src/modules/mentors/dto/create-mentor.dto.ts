import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MentorStatus, SupportedLocale } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateMentorDto {
  @ApiProperty({ example: 'alex.mentor@wise.edu' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiPropertyOptional({
    minLength: 8,
    description:
      'Optional initial password (if omitted, a high-entropy random password is auto-generated)',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ example: 'Alex Mentor' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullName?: string;

  @ApiPropertyOptional({ example: 'Alex' })
  @IsOptional()
  @IsString()
  @MaxLength(75)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Mentor' })
  @IsOptional()
  @IsString()
  @MaxLength(75)
  lastName?: string;

  @ApiPropertyOptional({ example: '+1 (617) 555-0199' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({ example: 'Essay & STEM Mentorship' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  specialization?: string;

  @ApiPropertyOptional({ example: 'USA & Europe' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  region?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 50 })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(50)
  capacity?: number;

  @ApiPropertyOptional({
    enum: MentorStatus,
    default: MentorStatus.PENDING,
    description:
      'Initial mentor status (defaults to PENDING; Admin can activate immediately or via activate endpoint).',
  })
  @IsOptional()
  @IsEnum(MentorStatus)
  status?: MentorStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string;

  @ApiPropertyOptional({ enum: SupportedLocale, default: SupportedLocale.EN })
  @IsOptional()
  @IsEnum(SupportedLocale)
  locale?: SupportedLocale;

  @ApiPropertyOptional({ example: 'UTC', default: 'UTC' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
