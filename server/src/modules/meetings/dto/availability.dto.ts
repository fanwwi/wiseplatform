import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AvailabilitySlotStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateManualSlotDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Admin only: target Curator ID' })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Admin only: target Mentor ID' })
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

  @ApiPropertyOptional({ example: '2026-12-26', description: 'Specific date YYYY-MM-DD in slot timezone' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date?: string;

  @ApiPropertyOptional({ example: '10:00', description: 'Start time HH:mm in slot timezone' })
  @IsOptional()
  @IsString()
  @Matches(TIME_HHMM_PATTERN, { message: 'startTime must be in HH:mm format.' })
  startTime?: string;

  @ApiPropertyOptional({ example: '11:00', description: 'End time HH:mm in slot timezone' })
  @IsOptional()
  @IsString()
  @Matches(TIME_HHMM_PATTERN, { message: 'endTime must be in HH:mm format.' })
  endTime?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Optional exact UTC start timestamp' })
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Optional exact UTC end timestamp' })
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @ApiPropertyOptional({ minimum: 15, maximum: 240, description: 'Optional meeting duration in minutes' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes?: number;

  @ApiPropertyOptional({ example: 'Asia/Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ maxLength: 300, example: 'Essay Brainstorm / Strategy Check-in' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class UpdateManualSlotDto {
  @ApiPropertyOptional({ example: '2026-12-26' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date?: string;

  @ApiPropertyOptional({ example: '10:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_HHMM_PATTERN, { message: 'startTime must be in HH:mm format.' })
  startTime?: string;

  @ApiPropertyOptional({ example: '11:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_HHMM_PATTERN, { message: 'endTime must be in HH:mm format.' })
  endTime?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  startAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  endAt?: string;

  @ApiPropertyOptional({ minimum: 15, maximum: 240 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes?: number;

  @ApiPropertyOptional({ example: 'Asia/Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ enum: [AvailabilitySlotStatus.AVAILABLE, AvailabilitySlotStatus.CANCELLED] })
  @IsOptional()
  @IsEnum(AvailabilitySlotStatus)
  status?: AvailabilitySlotStatus;
}

export class ListManagedSlotsQueryDto {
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

  @ApiPropertyOptional({ enum: ['ALL', 'AVAILABLE', 'BOOKED', 'CANCELLED', 'EXPIRED'] })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'AVAILABLE', 'BOOKED', 'CANCELLED', 'EXPIRED'])
  status?: 'ALL' | 'AVAILABLE' | 'BOOKED' | 'CANCELLED' | 'EXPIRED';

  @ApiPropertyOptional({ example: '2026-12-26' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date?: string;

  @ApiPropertyOptional({ example: '2026-12-24' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'fromDate must be in YYYY-MM-DD format.' })
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-01-31' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'toDate must be in YYYY-MM-DD format.' })
  toDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includePast?: boolean;

  @ApiPropertyOptional({ example: 'Asia/Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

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

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ example: '2026-12-26' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date?: string;

  @ApiPropertyOptional({ example: '2026-12-24' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'fromDate must be in YYYY-MM-DD format.' })
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-01-31' })
  @IsOptional()
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'toDate must be in YYYY-MM-DD format.' })
  toDate?: string;

  @ApiPropertyOptional({ example: 'Asia/Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  excludeMeetingId?: string;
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

export class GetMonthlyAvailabilityQueryDto {
  @ApiProperty({ example: 2027 })
  @Type(() => Number)
  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;

  @ApiProperty({ example: 1, minimum: 1, maximum: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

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
}

export interface MonthlyWeekdayRuleInput {
  enabled: boolean;
  startTime?: string;
  endTime?: string;
  breaks?: Array<{ startTime: string; endTime: string }>;
  ranges?: Array<{ startTime: string; endTime: string }>;
  slots?: Array<{ startTime: string; endTime: string }>;
}

export class GenerateMonthlyAvailabilityDto {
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

  @ApiProperty({ example: 2027 })
  @Type(() => Number)
  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;

  @ApiProperty({ example: 1, minimum: 1, maximum: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @ApiProperty({ example: 'Asia/Bishkek' })
  @IsString()
  @MaxLength(64)
  timezone!: string;

  @ApiPropertyOptional({ default: 60, minimum: 15, maximum: 240 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  slotDurationMinutes?: number;

  @ApiPropertyOptional({
    enum: ['INTERVALS', 'SUBDIVIDE'],
    description:
      'INTERVALS creates one availability slot per configured start/end interval; SUBDIVIDE splits ranges by slotDurationMinutes (legacy)',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['INTERVALS', 'SUBDIVIDE'])
  generationMode?: 'INTERVALS' | 'SUBDIVIDE';

  @ApiProperty({
    description:
      'Map of weekday index ("0"=Sunday .. "6"=Saturday) to { enabled, ranges?: [{ startTime, endTime }], slots?: [{ startTime, endTime }], startTime?, endTime?, breaks? }',
  })
  @IsObject()
  weeklySchedule!: Record<string, MonthlyWeekdayRuleInput>;

  @ApiPropertyOptional({
    type: [String],
    example: ['2027-01-15'],
    description: 'Specific YYYY-MM-DD dates in the selected month to mark unavailable',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(31)
  @IsString({ each: true })
  @Matches(DATE_KEY_PATTERN, { each: true, message: 'Each unavailable date must be YYYY-MM-DD.' })
  unavailableDates?: string[];

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'When true, replaces only future unbooked AVAILABLE slots in this month while keeping all BOOKED meetings intact',
  })
  @IsOptional()
  @IsBoolean()
  replaceUnbookedFutureSlots?: boolean;
}

export class ToggleUnavailableDateDto {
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

  @ApiProperty({ example: '2027-01-15' })
  @IsString()
  @Matches(DATE_KEY_PATTERN, { message: 'date must be in YYYY-MM-DD format.' })
  date!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  unavailable!: boolean;

  @ApiPropertyOptional({ example: 'Asia/Bishkek' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
