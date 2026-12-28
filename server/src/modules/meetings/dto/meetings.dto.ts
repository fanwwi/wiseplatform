import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  MeetingStatus,
  PriorityLevel,
  StaffTaskStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { IsSafeHttpUrl } from '../../../common/validators/safe-url.validator';

export class ListMeetingsQueryDto extends PaginationQueryDto {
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

  @ApiPropertyOptional({ enum: MeetingStatus })
  @IsOptional()
  @IsEnum(MeetingStatus)
  status?: MeetingStatus;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class GetAvailabilityQueryDto {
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

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  date?: string;
}

export class CreateMeetingDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'ID of the manually published AvailabilitySlot being booked',
  })
  @IsOptional()
  @IsUUID('4')
  slotId?: string;

  @ApiProperty({ example: 'Common App Essay Strategy Session', maxLength: 160 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  topic?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  @IsSafeHttpUrl()
  meetingUrl?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @ValidateIf((o: CreateMeetingDto) => !o.slotId)
  @IsDateString()
  scheduledStartAt?: string;

  @ApiPropertyOptional({ minimum: 15, maximum: 240 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes?: number;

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
}

export class UpdateMeetingDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional new published AvailabilitySlot ID when rescheduling',
  })
  @IsOptional()
  @IsUUID('4')
  slotId?: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  topic?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  @IsSafeHttpUrl()
  meetingUrl?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  scheduledStartAt?: string;

  @ApiPropertyOptional({ minimum: 15, maximum: 240 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes?: number;

  @ApiPropertyOptional({ enum: [MeetingStatus.SCHEDULED, MeetingStatus.COMPLETED] })
  @IsOptional()
  @IsIn([MeetingStatus.SCHEDULED, MeetingStatus.COMPLETED])
  status?: MeetingStatus;
}

export class CancelMeetingDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export const MEETING_SUMMARY_MAX_LENGTH = 20000;
export const MEETING_NOTE_FIELD_MAX_LENGTH = 5000;

function normalizeMeetingNoteInput(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.replace(/\r\n?/g, '\n').trim();
}

export class SaveMeetingNotesDto {
  @ApiPropertyOptional({ maxLength: MEETING_SUMMARY_MAX_LENGTH })
  @IsOptional()
  @Transform(({ value }) => normalizeMeetingNoteInput(value))
  @IsString()
  @MaxLength(MEETING_SUMMARY_MAX_LENGTH)
  meetingSummary?: string | null;

  @ApiPropertyOptional({ maxLength: MEETING_NOTE_FIELD_MAX_LENGTH })
  @IsOptional()
  @Transform(({ value }) => normalizeMeetingNoteInput(value))
  @IsString()
  @MaxLength(MEETING_NOTE_FIELD_MAX_LENGTH)
  topicsDiscussed?: string | null;

  @ApiPropertyOptional({ maxLength: MEETING_NOTE_FIELD_MAX_LENGTH })
  @IsOptional()
  @Transform(({ value }) => normalizeMeetingNoteInput(value))
  @IsString()
  @MaxLength(MEETING_NOTE_FIELD_MAX_LENGTH)
  studentProgress?: string | null;

  @ApiPropertyOptional({ maxLength: MEETING_NOTE_FIELD_MAX_LENGTH })
  @IsOptional()
  @Transform(({ value }) => normalizeMeetingNoteInput(value))
  @IsString()
  @MaxLength(MEETING_NOTE_FIELD_MAX_LENGTH)
  problemsOrQuestions?: string | null;

  @ApiPropertyOptional({ maxLength: MEETING_NOTE_FIELD_MAX_LENGTH })
  @IsOptional()
  @Transform(({ value }) => normalizeMeetingNoteInput(value))
  @IsString()
  @MaxLength(MEETING_NOTE_FIELD_MAX_LENGTH)
  additionalComments?: string | null;

  @ApiPropertyOptional({
    maxLength: MEETING_NOTE_FIELD_MAX_LENGTH,
    description: 'Private internal staff notes (never exposed to students)',
  })
  @IsOptional()
  @Transform(({ value }) => normalizeMeetingNoteInput(value))
  @IsString()
  @MaxLength(MEETING_NOTE_FIELD_MAX_LENGTH)
  internalStaffNotes?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'Set true to publish notes to the student and trigger a deduplicated notification; false saves as draft without notifying',
  })
  @IsOptional()
  @IsBoolean()
  publish?: boolean;
}

export class CreateFollowUpTaskDto {
  @ApiProperty({ example: 'Finalize personal statement outline', maxLength: 200 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  additionalInstructions?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({
    default: false,
    description: 'Set true to publish immediately to student and notify; false saves as draft',
  })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class UpdateFollowUpTaskDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string | null;

  @ApiPropertyOptional({ maxLength: 3000 })
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  additionalInstructions?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  @IsOptional()
  @ValidateIf((_, val) => val !== null)
  @IsDateString()
  deadlineAt?: string | null;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;
}

export class CreateMeetingHomeworkDto {
  @ApiProperty({ example: 'Write Common App Essay Draft 1', maxLength: 200 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instructions?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiProperty({ format: 'date-time' })
  @IsDateString()
  deadlineAt!: string;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;
}

export class UpdateMeetingHomeworkDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instructions?: string | null;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  deadlineAt?: string;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;
}

export class ListStaffTasksQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;

  @ApiPropertyOptional({
    enum: ['OPEN', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'ALL'],
    default: 'ALL',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['OPEN', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'ALL'])
  status?: 'OPEN' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE' | 'ALL';

  @ApiPropertyOptional({
    enum: ['ALL', 'STUDENT_REQUEST', 'MEETING_FOLLOW_UP', 'PERSONAL'],
    default: 'ALL',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'STUDENT_REQUEST', 'MEETING_FOLLOW_UP', 'PERSONAL'])
  source?: 'ALL' | 'STUDENT_REQUEST' | 'MEETING_FOLLOW_UP' | 'PERSONAL';

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({
    enum: ['deadline', 'createdAt', 'priority'],
    default: 'deadline',
  })
  @IsOptional()
  @IsIn(['deadline', 'createdAt', 'priority'])
  sortBy?: 'deadline' | 'createdAt' | 'priority';
}

export class CreateMeetingStaffTaskDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional meeting ID this personal advisor task/note belongs to',
  })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional student profile ID associated with this task/note',
  })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiProperty({ example: 'Send scholarship checklist after our call', maxLength: 200 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ enum: StaffTaskStatus, default: StaffTaskStatus.PENDING })
  @IsOptional()
  @IsEnum(StaffTaskStatus)
  status?: StaffTaskStatus;
}

export class UpdateMeetingStaffTaskDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @IsOptional()
  @ValidateIf((_, val) => val !== null)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @IsOptional()
  @ValidateIf((_, val) => val !== null)
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  @IsOptional()
  @ValidateIf((_, val) => val !== null)
  @IsDateString()
  dueAt?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @ValidateIf((_, val) => val !== null)
  @IsUUID('4')
  studentId?: string | null;

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ enum: StaffTaskStatus })
  @IsOptional()
  @IsEnum(StaffTaskStatus)
  status?: StaffTaskStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;
}

export class ListAdminStaffTasksQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter tasks by specific staff owner User UUID',
  })
  @IsOptional()
  @IsUUID('4')
  ownerUserId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter Curator Tasks by CuratorProfile UUID',
  })
  @IsOptional()
  @IsUUID('4')
  curatorId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter Mentor Tasks by MentorProfile UUID',
  })
  @IsOptional()
  @IsUUID('4')
  mentorId?: string;

  @ApiPropertyOptional({
    enum: ['OPEN', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'ALL'],
    default: 'ALL',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['OPEN', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'ALL'])
  status?: 'OPEN' | 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'OVERDUE' | 'ALL';

  @ApiPropertyOptional({ enum: PriorityLevel })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({
    enum: ['ALL', 'STUDENT_REQUEST', 'MEETING_FOLLOW_UP', 'PERSONAL'],
    default: 'ALL',
  })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['ALL', 'STUDENT_REQUEST', 'MEETING_FOLLOW_UP', 'PERSONAL'])
  source?: 'ALL' | 'STUDENT_REQUEST' | 'MEETING_FOLLOW_UP' | 'PERSONAL';

  @ApiPropertyOptional({
    description: 'Filter tasks with deadline on or after this date (ISO 8601 or YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString()
  deadlineFrom?: string;

  @ApiPropertyOptional({
    description: 'Filter tasks with deadline on or before this date (ISO 8601 or YYYY-MM-DD)',
  })
  @IsOptional()
  @IsDateString()
  deadlineTo?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  overdueOnly?: boolean;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({
    enum: ['deadline', 'createdAt', 'priority', 'status', 'ownerName'],
    default: 'deadline',
  })
  @IsOptional()
  @IsIn(['deadline', 'createdAt', 'priority', 'status', 'ownerName'])
  sortBy?: 'deadline' | 'createdAt' | 'priority' | 'status' | 'ownerName';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class AdminCreateStaffTaskDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Target staff owner User UUID (must belong to a CURATOR or MENTOR)',
  })
  @IsUUID('4')
  ownerUserId!: string;

  @ApiProperty({
    enum: ['CURATOR', 'MENTOR'],
    description: 'Explicit staff role for the task owner (CURATOR or MENTOR)',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(['CURATOR', 'MENTOR'])
  ownerRole!: 'CURATOR' | 'MENTOR';

  @ApiProperty({ example: 'Review student university shortlist', maxLength: 200 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @ApiPropertyOptional({ enum: PriorityLevel, default: PriorityLevel.MEDIUM })
  @IsOptional()
  @IsEnum(PriorityLevel)
  priority?: PriorityLevel;

  @ApiPropertyOptional({ enum: StaffTaskStatus, default: StaffTaskStatus.PENDING })
  @IsOptional()
  @IsEnum(StaffTaskStatus)
  status?: StaffTaskStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  meetingId?: string;
}

export class AdminUpdateStaffTaskDto extends UpdateMeetingStaffTaskDto {}
