import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type {
  EnabledCategoriesMap,
  ReminderPreferencesMap,
  StudentSyncConfig,
} from '../calendar-sync.types';

export class ConnectGoogleCalendarQueryDto {
  @ApiPropertyOptional({
    description:
      'Optional allowlisted frontend path to return to after OAuth callback (e.g. /student/profile, /profile/curator, /profile/mentor, /admin/settings)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  returnPath?: string;
}

export class GoogleOAuthCallbackQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  error?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  error_description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  error_uri?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authuser?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  prompt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  hd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  iss?: string;
}

export class UpdateCalendarSyncSettingsDto {
  @ApiPropertyOptional({
    description: 'Global automatic synchronization toggle (pausing preserves existing events)',
  })
  @IsOptional()
  @IsBoolean()
  syncEnabled?: boolean;

  @ApiPropertyOptional({
    description: 'Per-category synchronization toggles (validated against caller role)',
  })
  @IsOptional()
  @IsObject()
  enabledCategories?: Partial<EnabledCategoriesMap>;

  @ApiPropertyOptional({
    description:
      'Per-category native Google Calendar reminder overrides (popup/email, 0..40320 minutes, max 5)',
  })
  @IsOptional()
  @IsObject()
  reminderPreferences?: ReminderPreferencesMap;

  @ApiPropertyOptional({
    description:
      'Staff-only student academic synchronization scope (NONE | ALL_AUTHORIZED | SELECTED) and selectedStudentIds (validated server-side against caller authorization)',
  })
  @IsOptional()
  @IsObject()
  studentSyncConfig?: Partial<StudentSyncConfig>;
}

export class DisconnectGoogleCalendarQueryDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'When true, explicitly deletes WISE-created events from Google Calendar before disconnecting (never touches unrelated personal events). Default false preserves calendar history.',
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  removeSyncedEvents?: boolean;
}
