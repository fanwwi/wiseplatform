import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DigestFrequency,
  NotificationEventType,
  NotificationRecipientScope,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { IsSafeRelativeHref } from '../../../common/validators/safe-url.validator';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === ''
      ? undefined
      : value === 'true' || value === true,
  )
  @IsBoolean()
  isRead?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined || value === ''
      ? undefined
      : value === 'true' || value === true,
  )
  @IsBoolean()
  unreadOnly?: boolean;

  @ApiPropertyOptional({ enum: NotificationEventType })
  @IsOptional()
  @IsEnum(NotificationEventType)
  eventType?: NotificationEventType;
}

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  newSubmissions?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  overdueAlerts?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  deadlineReminders?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  goalReviewRequests?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  assignmentUpdates?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  feedbackAlerts?: boolean;

  @ApiPropertyOptional({ enum: DigestFrequency })
  @IsOptional()
  @IsEnum(DigestFrequency)
  digestFrequency?: DigestFrequency;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  inAppEnabled?: boolean;
}

export class CreateBroadcastDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiProperty({ maxLength: 3000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  message!: string;

  @ApiPropertyOptional({
    enum: NotificationEventType,
    default: NotificationEventType.NEW_FEEDBACK,
  })
  @IsOptional()
  @IsEnum(NotificationEventType)
  eventType?: NotificationEventType;

  @ApiProperty({ enum: NotificationRecipientScope })
  @IsEnum(NotificationRecipientScope)
  recipientScope!: NotificationRecipientScope;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  targetGroupId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  targetStudentId?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsSafeRelativeHref()
  @MaxLength(300)
  targetHref?: string;
}

export class SendStaffReminderDto {
  @ApiProperty({ maxLength: 200 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @ApiProperty({ maxLength: 3000 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  message!: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'CuratorProfile UUIDs to receive the reminder',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  curatorIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'MentorProfile UUIDs to receive the reminder',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  mentorIds?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional StudentProfile UUID to deep-link the reminder to the student card',
  })
  @IsOptional()
  @IsUUID('4')
  studentId?: string;
}
