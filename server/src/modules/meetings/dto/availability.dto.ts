import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AvailabilityExceptionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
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
  ValidateNested,
} from 'class-validator';
import { AvailabilitySlotDto } from './meetings.dto';

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class GetAvailableSlotsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  mentorId?: string;

  @ApiPropertyOptional({ enum: ['CURATOR', 'MENTOR'] })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['CURATOR', 'MENTOR'])
  hostRole?: 'CURATOR' | 'MENTOR';

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional student ID to also exclude student conflicts (Staff/Admin)',
  })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ example: '2026-12-28', description: 'Single date YYYY-MM-DD in viewer timezone' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date?: string;

  @ApiPropertyOptional({ example: '2026-12-24', description: 'Start date YYYY-MM-DD in viewer timezone' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'fromDate must be in YYYY-MM-DD format.' })
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-01-07', description: 'End date YYYY-MM-DD in viewer timezone' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'toDate must be in YYYY-MM-DD format.' })
  toDate?: string;

  @ApiPropertyOptional({ minimum: 15, maximum: 180, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(180)
  durationMinutes?: number;

  @ApiPropertyOptional({
    example: 'Asia/Bishkek',
    description: 'Viewer IANA timezone for slot display and date filtering',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Meeting ID to exclude when rescheduling an existing meeting',
  })
  @IsOptional()
  @IsUUID('4')
  excludeMeetingId?: string;
}

export class CreateAvailabilityExceptionDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Admin only: target curator ID' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Admin only: target mentor ID' })
  @IsOptional()
  @IsUUID('4')
  mentorId?: string;

  @ApiPropertyOptional({ enum: ['CURATOR', 'MENTOR'] })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['CURATOR', 'MENTOR'])
  hostRole?: 'CURATOR' | 'MENTOR';

  @ApiProperty({ enum: AvailabilityExceptionType })
  @IsEnum(AvailabilityExceptionType)
  type!: AvailabilityExceptionType;

  @ApiProperty({ example: '2026-12-31', description: 'Date YYYY-MM-DD in host timezone' })
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date!: string;

  @ApiPropertyOptional({
    example: '2027-01-02',
    description: 'Optional inclusive end date YYYY-MM-DD for multi-day BLOCKED_DATE',
  })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'endDate must be in YYYY-MM-DD format.' })
  endDate?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1439 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number;

  @ApiPropertyOptional({ minimum: 15, maximum: 1440 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(1440)
  endMinute?: number;

  @ApiPropertyOptional({ minimum: 15, maximum: 180 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(180)
  slotDurationMinutes?: number;

  @ApiPropertyOptional({ maxLength: 240 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(240)
  reason?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isHoliday?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Confirm saving even when existing scheduled meetings are affected (existing meetings are NEVER deleted)',
  })
  @IsOptional()
  @IsBoolean()
  acknowledgeConflicts?: boolean;
}

export class PreviewAvailabilityConflictsDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  mentorId?: string;

  @ApiPropertyOptional({ enum: ['CURATOR', 'MENTOR'] })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['CURATOR', 'MENTOR'])
  hostRole?: 'CURATOR' | 'MENTOR';

  @ApiPropertyOptional({ example: 'Asia/Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ type: [AvailabilitySlotDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(70)
  @ValidateNested({ each: true })
  @Type(() => AvailabilitySlotDto)
  slots?: AvailabilitySlotDto[];

  @ApiPropertyOptional({ type: CreateAvailabilityExceptionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateAvailabilityExceptionDto)
  addException?: CreateAvailabilityExceptionDto;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  removeExceptionId?: string;
}

export class AdminAvailabilityOverviewQueryDto {
  @ApiPropertyOptional({ enum: ['ALL', 'CURATOR', 'MENTOR'], default: 'ALL' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'CURATOR', 'MENTOR'])
  hostRole?: 'ALL' | 'CURATOR' | 'MENTOR';

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  search?: string;
}
